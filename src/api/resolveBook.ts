import { CONFIG } from '../config';
import { getCachedBookCoverLookup, setCachedBookCoverLookup } from '../db';
import { pickFirstIsbn, sanitizeIsbn } from '../utils/bookCover';
import { dedupeLanguages, normalizePosterUrl } from '../utils/format';
import { extractMatchYear, normalizeTitle } from '../utils/match';
import { fetchWithTimeout } from './providers/types';

export const STRICT_BOOK_SEARCH_FIELDS =
  'key,title,author_name,first_publish_year,cover_i,cover_edition_key,isbn,edition_count,language,number_of_pages_median';

export interface OpenLibrarySearchCandidate {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  cover_edition_key?: string;
  isbn?: string[];
  edition_count?: number;
  language?: string[];
  number_of_pages_median?: number;
}

interface OpenLibrarySearchPayload {
  docs?: OpenLibrarySearchCandidate[];
}

export interface ResolvedBookMatch {
  olWorkKey: string;
  title: string;
  metaTitle: string;
  authors?: string[];
  creator?: string;
  releaseYear?: string;
  coverId?: number;
  coverEditionKey?: string;
  isbn?: string;
  posterUrl?: string;
  pageCount?: number;
  languages: string[];
  editionCount: number;
  score: number;
  fromCache?: boolean;
}

function parseWorkKey(raw?: string): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^ol-/i, '').replace(/^\/?works\//i, '').trim();
  return /^OL\d+W$/i.test(cleaned) ? cleaned.toUpperCase() : null;
}

function parseEditionKey(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^\/?books\//i, '').trim();
  return /^OL\d+M$/i.test(cleaned) ? cleaned.toUpperCase() : undefined;
}

function buildCoverUrl(coverId?: number): string | undefined {
  if (typeof coverId !== 'number' || !Number.isFinite(coverId) || coverId <= 0) return undefined;
  return `${CONFIG.OPEN_LIBRARY_COVER_URL}/${Math.round(coverId)}-M.jpg`;
}

function normalizeAuthorText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractLastName(fullName: string): string {
  const parts = normalizeAuthorText(fullName).split(' ').filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : '';
}

function splitAuthorHints(rawAuthor?: string | string[]): string[] {
  if (!rawAuthor) return [];
  const rawList = Array.isArray(rawAuthor) ? rawAuthor : rawAuthor.split(/[,;&]+/);
  return rawList.map((name) => name.trim()).filter(Boolean);
}

function hasAuthorOverlap(hintAuthors: string[], candidateAuthors: string[]): boolean {
  if (hintAuthors.length === 0) return true;
  if (candidateAuthors.length === 0) return false;

  const hintLastNames = new Set(hintAuthors.map(extractLastName).filter(Boolean));
  const hintFullNames = new Set(hintAuthors.map(normalizeAuthorText).filter(Boolean));

  for (const cand of candidateAuthors) {
    const normCand = normalizeAuthorText(cand);
    const candLast = extractLastName(cand);
    if (normCand && hintFullNames.has(normCand)) return true;
    if (candLast && hintLastNames.has(candLast)) return true;
  }

  return false;
}

/**
 * Checks whether `candidateTitle` starts with `entryTitle` followed by a colon or dash subtitle separator.
 */
function isSubtitleMatch(rawEntryTitle: string, rawCandidateTitle: string): boolean {
  const normEntry = normalizeTitle(rawEntryTitle);
  if (!normEntry) return false;

  const splitParts = rawCandidateTitle.split(/\s*(?::|—|–|\s-\s)\s*/);
  if (splitParts.length < 2) return false;

  const mainPart = splitParts[0]?.trim() ?? '';
  if (!mainPart) return false;

  return normalizeTitle(mainPart) === normEntry;
}

export interface ScoredBookCandidate {
  candidate: OpenLibrarySearchCandidate;
  workKey: string;
  score: number;
  exactTitle: boolean;
  editionCount: number;
  hasCover: boolean;
}

/**
 * Pure scoring function implementing strict book matching rules:
 * - Exact normalized title = 60
 * - Candidate starts with entry title followed by colon or dash subtitle = 40
 * - Any other partial match = reject immediately
 * - If author hint exists: normalized last-name overlap = +30; zero overlap = reject immediately
 * - If year hint exists and |candidateYear - hintYear| > 1: -15
 * - Tie-break: higher edition_count, then presence of cover_i
 * - Accept best candidate ONLY if score >= 60 AND, when no author hint exists,
 *   no other candidate with a different work key shares the exact normalized title.
 */
export function selectBestBookCandidate(
  candidates: OpenLibrarySearchCandidate[],
  query: { title: string; author?: string | string[]; releaseYear?: string }
): ScoredBookCandidate | null {
  const normEntryTitle = normalizeTitle(query.title);
  if (!normEntryTitle) return null;

  const authorHints = splitAuthorHints(query.author);
  const yearHintStr = extractMatchYear(query.releaseYear);
  const yearHint = yearHintStr ? Number(yearHintStr) : null;

  const scored: ScoredBookCandidate[] = [];
  const exactTitleWorkKeys = new Set<string>();

  for (const candidate of candidates) {
    const rawTitle = candidate.title?.trim();
    const workKey = parseWorkKey(candidate.key);
    if (!rawTitle || !workKey) continue;

    const normCandidateTitle = normalizeTitle(rawTitle);
    const exactTitle = normCandidateTitle === normEntryTitle;
    const subtitleTitle = !exactTitle && isSubtitleMatch(query.title, rawTitle);

    if (!exactTitle && !subtitleTitle) {
      // Any other partial match is rejected immediately
      continue;
    }

    let score = exactTitle ? 60 : 40;

    if (authorHints.length > 0) {
      const candidateAuthors = Array.isArray(candidate.author_name)
        ? candidate.author_name.map((a) => a.trim()).filter(Boolean)
        : [];
      if (!hasAuthorOverlap(authorHints, candidateAuthors)) {
        // Zero author overlap when author hint exists -> reject immediately
        continue;
      }
      score += 30;
    }

    if (
      yearHint !== null &&
      typeof candidate.first_publish_year === 'number' &&
      Number.isFinite(candidate.first_publish_year)
    ) {
      if (Math.abs(candidate.first_publish_year - yearHint) > 1) {
        score -= 15;
      }
    }

    if (exactTitle) {
      exactTitleWorkKeys.add(workKey);
    }

    scored.push({
      candidate,
      workKey,
      score,
      exactTitle,
      editionCount:
        typeof candidate.edition_count === 'number' && Number.isFinite(candidate.edition_count)
          ? candidate.edition_count
          : 0,
      hasCover: typeof candidate.cover_i === 'number' && candidate.cover_i > 0,
    });
  }

  if (scored.length === 0) return null;

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.editionCount !== a.editionCount) return b.editionCount - a.editionCount;
    if (a.hasCover !== b.hasCover) return a.hasCover ? -1 : 1;
    return 0;
  });

  const best = scored[0];
  if (!best || best.score < 60) return null;

  // Without an author hint, refuse ambiguous ties where multiple distinct works share the exact title
  if (authorHints.length === 0 && exactTitleWorkKeys.size > 1) {
    return null;
  }

  return best;
}

export interface ResolveBookOptions {
  title: string;
  author?: string | string[];
  releaseYear?: string;
  bypassCache?: boolean;
  signal?: AbortSignal;
}

/**
 * Strict Open Library resolver used by EVERY automatic book lookup.
 * Uses field-specific `title=` (and optional `author=`) query parameters — NEVER loose `q=`.
 * Returns null if no candidate passes confidence and ambiguity checks.
 */
export async function resolveBook(
  options: ResolveBookOptions
): Promise<ResolvedBookMatch | null> {
  const cleanTitle = options.title.trim();
  if (!cleanTitle) return null;

  const authorHints = splitAuthorHints(options.author);
  const primaryAuthor = authorHints[0] ?? '';
  const yearHint = extractMatchYear(options.releaseYear) ?? '';

  const cacheKey = `strict:${normalizeTitle(cleanTitle)}::${normalizeAuthorText(primaryAuthor)}::${yearHint}`;

  if (!options.bypassCache) {
    const cached = await getCachedBookCoverLookup(cacheKey);
    if (cached) {
      if (!cached.olWorkKey) return null;
      return {
        olWorkKey: cached.olWorkKey,
        title: cleanTitle,
        metaTitle: cleanTitle,
        coverId: cached.coverId,
        coverEditionKey: cached.coverEditionKey,
        isbn: cached.isbn,
        posterUrl: cached.posterUrl,
        languages: [],
        editionCount: 0,
        score: 60,
        fromCache: true,
      };
    }
  }

  const searchUrl = new URL(CONFIG.OPEN_LIBRARY_SEARCH_URL);
  searchUrl.searchParams.set('title', cleanTitle);
  if (primaryAuthor) {
    searchUrl.searchParams.set('author', primaryAuthor);
  }
  searchUrl.searchParams.set('limit', '10');
  searchUrl.searchParams.set('fields', STRICT_BOOK_SEARCH_FIELDS);

  const response = await fetchWithTimeout(
    searchUrl.toString(),
    { signal: options.signal, headers: { Accept: 'application/json' } },
    CONFIG.REQUEST_TIMEOUT_MS
  );

  if (!response.ok) {
    throw new Error(`Open Library HTTP ${response.status}`);
  }

  const data = (await response.json()) as OpenLibrarySearchPayload;
  const docs = Array.isArray(data.docs) ? data.docs : [];
  const best = selectBestBookCandidate(docs, {
    title: cleanTitle,
    author: authorHints,
    releaseYear: options.releaseYear,
  });

  if (!best) {
    // Cache negative result so automatic routines do not repeatedly hit Open Library for unresolved titles
    await setCachedBookCoverLookup({
      cacheKey,
      coverId: undefined,
      coverEditionKey: undefined,
      isbn: undefined,
      olWorkKey: undefined,
      posterUrl: undefined,
    });
    return null;
  }

  const doc = best.candidate;
  const coverId =
    typeof doc.cover_i === 'number' && doc.cover_i > 0 ? Math.round(doc.cover_i) : undefined;
  const coverEditionKey = parseEditionKey(doc.cover_edition_key);
  const isbn = sanitizeIsbn(pickFirstIsbn(doc.isbn));
  const posterUrl = normalizePosterUrl(buildCoverUrl(coverId));
  const authors = Array.isArray(doc.author_name)
    ? doc.author_name.map((a) => a.trim()).filter(Boolean)
    : undefined;
  const matchedTitle = doc.title?.trim() || cleanTitle;

  await setCachedBookCoverLookup({
    cacheKey,
    coverId,
    coverEditionKey,
    isbn,
    olWorkKey: best.workKey,
    posterUrl,
  });

  await setCachedBookCoverLookup({
    cacheKey: `work:${best.workKey.toLowerCase()}`,
    coverId,
    coverEditionKey,
    isbn,
    olWorkKey: best.workKey,
    posterUrl,
  });

  return {
    olWorkKey: best.workKey,
    title: matchedTitle,
    metaTitle: matchedTitle,
    authors: authors && authors.length > 0 ? authors : undefined,
    creator: authors && authors.length > 0 ? authors.join(', ') : undefined,
    releaseYear:
      typeof doc.first_publish_year === 'number' && doc.first_publish_year > 0
        ? String(doc.first_publish_year)
        : undefined,
    coverId,
    coverEditionKey,
    isbn,
    posterUrl,
    pageCount:
      typeof doc.number_of_pages_median === 'number' && doc.number_of_pages_median > 0
        ? Math.round(doc.number_of_pages_median)
        : undefined,
    languages: doc.language ? dedupeLanguages(doc.language) : [],
    editionCount: best.editionCount,
    score: best.score,
    fromCache: false,
  };
}
