import { CONFIG } from '../config';
import { normalizeTitle } from '../utils/match';
import { pickFirstIsbn } from '../utils/bookCover';
import { dedupeLanguages } from '../utils/format';
import { fetchWithTimeout } from './providers/types';

export const STRICT_BOOK_SEARCH_FIELDS =
  'key,title,author_name,first_publish_year,cover_i,cover_edition_key,isbn,edition_count,language,number_of_pages_median';

export interface StrictBookDoc {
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

interface StrictBookSearchResponse {
  docs?: StrictBookDoc[];
}

export interface ResolvedBookMatch {
  olWorkKey: string;
  title: string;
  metaTitle: string;
  authors?: string[];
  firstPublishYear?: string;
  coverId?: number;
  coverEditionKey?: string;
  isbn?: string;
  editionCount: number;
  languages: string[];
  pageCount?: number;
  score: number;
}

export interface ResolveBookInput {
  title: string;
  author?: string;
  year?: string | number;
}

function normalizeTextToken(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractLastName(rawAuthor: string): string {
  const cleaned = normalizeTextToken(rawAuthor);
  if (!cleaned) return '';
  const parts = cleaned.split(' ').filter(Boolean);
  return parts[parts.length - 1] ?? '';
}

function extractAuthorLastNames(rawAuthor: string): Set<string> {
  const result = new Set<string>();
  for (const part of rawAuthor.split(/[,;&/]+|\band\b/i)) {
    const last = extractLastName(part);
    if (last.length >= 2) {
      result.add(last);
    }
  }
  return result;
}

function parseWorkKey(raw?: string): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^ol-/i, '').replace(/^\/?works\//i, '');
  return /^OL\d+W$/i.test(cleaned) ? cleaned.toUpperCase() : null;
}

function parseEditionKey(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^\/?books\//i, '');
  return /^OL\d+M$/i.test(cleaned) ? cleaned.toUpperCase() : undefined;
}

function parseYearHint(raw?: string | number): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 1000 && raw <= 2200) {
    return Math.round(raw);
  }
  if (typeof raw === 'string') {
    const match = /(\d{4})/.exec(raw.trim());
    if (match) {
      const parsed = Number(match[1]);
      if (parsed >= 1000 && parsed <= 2200) return parsed;
    }
  }
  return null;
}

/**
 * Checks whether a candidate title is the entry title followed by a subtitle
 * separator (":" or "-", "–", "—").
 */
function isSubtitleMatch(candidateTitle: string, entryTitle: string): boolean {
  const normEntry = normalizeTitle(entryTitle);
  if (!normEntry) return false;

  const sepMatch = /^(.+?)\s*[:\-–—]\s+.+$/.exec(candidateTitle.trim());
  if (!sepMatch) return false;
  return normalizeTitle(sepMatch[1]) === normEntry;
}

interface ScoredCandidate {
  doc: StrictBookDoc;
  workKey: string;
  normTitle: string;
  score: number;
  editionCount: number;
  hasCover: boolean;
}

/**
 * Pure scoring & acceptance function for Open Library book candidates.
 * Returns null if no candidate meets the strict confidence threshold.
 */
export function selectStrictBookCandidate(
  docs: StrictBookDoc[],
  input: ResolveBookInput
): ResolvedBookMatch | null {
  const entryTitle = input.title.trim();
  const normEntryTitle = normalizeTitle(entryTitle);
  if (!normEntryTitle) return null;

  const authorHint = input.author?.trim() ?? '';
  const hintLastNames = authorHint ? extractAuthorLastNames(authorHint) : new Set<string>();
  const hasAuthorHint = hintLastNames.size > 0;
  const yearHint = parseYearHint(input.year);

  const scored: ScoredCandidate[] = [];

  for (const doc of docs) {
    const workKey = parseWorkKey(doc.key);
    const candidateTitle = doc.title?.trim() ?? '';
    if (!workKey || !candidateTitle) continue;

    const normCandidateTitle = normalizeTitle(candidateTitle);
    let score = 0;

    if (normCandidateTitle === normEntryTitle) {
      score = 60;
    } else if (isSubtitleMatch(candidateTitle, entryTitle)) {
      score = 40;
    } else {
      // Any other partial match is rejected immediately
      continue;
    }

    if (hasAuthorHint) {
      const candidateAuthors = Array.isArray(doc.author_name) ? doc.author_name : [];
      const candidateLastNames = new Set<string>();
      for (const a of candidateAuthors) {
        const last = extractLastName(a);
        if (last) candidateLastNames.add(last);
      }

      let hasOverlap = false;
      for (const hintLast of hintLastNames) {
        if (candidateLastNames.has(hintLast)) {
          hasOverlap = true;
          break;
        }
      }
      if (!hasOverlap) {
        // Zero author overlap when author hint exists -> reject immediately
        continue;
      }
      score += 30;
    }

    if (
      yearHint !== null &&
      typeof doc.first_publish_year === 'number' &&
      Number.isFinite(doc.first_publish_year)
    ) {
      if (Math.abs(doc.first_publish_year - yearHint) > 1) {
        score -= 15;
      }
    }

    const editionCount =
      typeof doc.edition_count === 'number' && Number.isFinite(doc.edition_count)
        ? Math.max(0, Math.round(doc.edition_count))
        : 0;
    const hasCover = typeof doc.cover_i === 'number' && doc.cover_i > 0;

    scored.push({
      doc,
      workKey,
      normTitle: normCandidateTitle,
      score,
      editionCount,
      hasCover,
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
  if (best.score < 60) return null;

  // Without an author hint, reject if another work key shares the exact normalized title
  if (!hasAuthorHint) {
    const ambiguous = scored.some(
      (item) =>
        item.workKey !== best.workKey && item.normTitle === best.normTitle
    );
    if (ambiguous) return null;
  }

  const doc = best.doc;
  const coverId =
    typeof doc.cover_i === 'number' && doc.cover_i > 0 ? Math.round(doc.cover_i) : undefined;
  const authors = Array.isArray(doc.author_name)
    ? doc.author_name.map((a) => a.trim()).filter(Boolean)
    : undefined;

  return {
    olWorkKey: best.workKey,
    title: doc.title?.trim() ?? entryTitle,
    metaTitle: doc.title?.trim() ?? entryTitle,
    authors: authors && authors.length > 0 ? authors : undefined,
    firstPublishYear:
      typeof doc.first_publish_year === 'number' && Number.isFinite(doc.first_publish_year)
        ? String(Math.round(doc.first_publish_year))
        : undefined,
    coverId,
    coverEditionKey: parseEditionKey(doc.cover_edition_key),
    isbn: pickFirstIsbn(doc.isbn),
    editionCount: best.editionCount,
    languages: Array.isArray(doc.language) ? dedupeLanguages(doc.language) : [],
    pageCount:
      typeof doc.number_of_pages_median === 'number' && doc.number_of_pages_median > 0
        ? Math.round(doc.number_of_pages_median)
        : undefined,
    score: best.score,
  };
}

/**
 * Strictly resolves a book via Open Library field-specific search (`title=` and
 * optional `author=`, NEVER loose `q=`). Returns null whenever no single
 * candidate passes the confidence threshold.
 */
export async function resolveBook(
  input: ResolveBookInput,
  signal?: AbortSignal
): Promise<ResolvedBookMatch | null> {
  const cleanTitle = input.title.trim();
  if (!cleanTitle) return null;
  const cleanAuthor = input.author?.trim() ?? '';

  const url = new URL(CONFIG.OPEN_LIBRARY_SEARCH_URL);
  url.searchParams.set('title', cleanTitle);
  if (cleanAuthor) {
    url.searchParams.set('author', cleanAuthor);
  }
  url.searchParams.set('limit', '10');
  url.searchParams.set('fields', STRICT_BOOK_SEARCH_FIELDS);

  const response = await fetchWithTimeout(
    url.toString(),
    { signal, headers: { Accept: 'application/json' } },
    CONFIG.REQUEST_TIMEOUT_MS
  );
  if (!response.ok) return null;

  const data = (await response.json()) as StrictBookSearchResponse;
  return selectStrictBookCandidate(data.docs ?? [], input);
}
