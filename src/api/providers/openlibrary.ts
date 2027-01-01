import { CONFIG } from '../../config';
import { getCachedBookCoverLookup, setCachedBookCoverLookup } from '../../db';
import { buildCoverIdUrl, pickFirstIsbn, sanitizeIsbn } from '../../utils/bookCover';
import { dedupeLanguages, normalizePosterUrl } from '../../utils/format';
import { resolveBook } from '../resolveBook';
import { extractYear, fetchWithTimeout, type NormalizedMediaItem } from './types';

export const OPEN_LIBRARY_SEARCH_FIELDS =
  'key,title,author_name,first_publish_year,cover_i,cover_edition_key,isbn,edition_count,language,number_of_pages_median';

interface OpenLibraryDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  cover_edition_key?: string;
  isbn?: string[];
  number_of_pages_median?: number;
  language?: string[];
}

interface OpenLibraryResponse {
  docs?: OpenLibraryDoc[];
}

interface OpenLibraryWork {
  title?: string;
  description?: string | { value?: string };
  covers?: number[];
  subjects?: string[];
  first_publish_date?: string;
  authors?: Array<{ author?: { key?: string } }>;
}

interface OpenLibraryEdition {
  key?: string;
  number_of_pages?: number;
  publishers?: string[];
  isbn_13?: string[];
  isbn_10?: string[];
  covers?: number[];
  languages?: Array<{ key?: string }>;
}

interface OpenLibraryEditionsResponse {
  entries?: OpenLibraryEdition[];
}

interface OpenLibraryRatingsResponse {
  summary?: {
    average?: number | null;
    count?: number | null;
  };
}

interface OpenLibraryAuthor {
  name?: string;
}

export function buildOpenLibraryCoverUrl(coverId?: number): string | undefined {
  return buildCoverIdUrl(coverId);
}

export function parseOpenLibraryWorkKey(externalId?: string): string | null {
  if (!externalId) return null;
  const trimmed = externalId.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('ol-')) {
    const key = trimmed.slice(3).replace(/^\/?works\//, '');
    return key && /^OL\d+W$/i.test(key) ? key : null;
  }
  const worksMatch = /^\/?works\/(OL\d+W)$/i.exec(trimmed);
  if (worksMatch) return worksMatch[1];
  if (/^OL\d+W$/i.test(trimmed)) return trimmed;
  return null;
}

function parseEditionKey(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^\/?books\//i, '');
  return /^OL\d+M$/i.test(cleaned) ? cleaned : undefined;
}

function extractOpenLibraryDescription(
  raw?: string | { value?: string }
): string | undefined {
  const text = typeof raw === 'string' ? raw : raw?.value;
  if (!text) return undefined;
  const cleaned = text.trim();
  if (!cleaned) return undefined;
  return cleaned;
}

function pickTopSubjects(subjects?: string[]): string[] | undefined {
  if (!Array.isArray(subjects) || subjects.length === 0) return undefined;
  const seen = new Set<string>();
  const picked: string[] = [];
  for (const raw of subjects) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (trimmed.length > 42 || trimmed.includes('--')) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(trimmed);
    if (picked.length >= 5) break;
  }
  if (picked.length > 0) return picked;
  return subjects
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 5);
}

export async function searchOpenLibraryBooks(
  query: string,
  signal?: AbortSignal
): Promise<NormalizedMediaItem[]> {
  const url = new URL(CONFIG.OPEN_LIBRARY_SEARCH_URL);
  url.searchParams.set('q', query);
  url.searchParams.set('limit', String(CONFIG.MAX_SUGGESTIONS));
  url.searchParams.set('fields', OPEN_LIBRARY_SEARCH_FIELDS);

  const response = await fetchWithTimeout(
    url.toString(),
    { signal, headers: { Accept: 'application/json' } },
    8000
  );
  if (!response.ok) {
    throw new Error(`Open Library HTTP ${response.status}`);
  }

  const data = (await response.json()) as OpenLibraryResponse;
  return (data.docs ?? [])
    .slice(0, CONFIG.MAX_SUGGESTIONS)
    .filter((doc) => Boolean(doc.title))
    .map((doc, idx) => {
      const workKey = doc.key ? doc.key.replace(/^\/works\//, '') : undefined;
      const authors = Array.isArray(doc.author_name)
        ? doc.author_name.map((a) => a.trim()).filter(Boolean)
        : undefined;
      const coverId =
        typeof doc.cover_i === 'number' && doc.cover_i > 0 ? Math.round(doc.cover_i) : undefined;
      const coverEditionKey = parseEditionKey(doc.cover_edition_key);
      const firstIsbn = pickFirstIsbn(doc.isbn);

      return {
        title: doc.title ?? 'Untitled',
        releaseYear: doc.first_publish_year ? String(doc.first_publish_year) : undefined,
        posterUrl: buildOpenLibraryCoverUrl(coverId),
        coverId,
        coverEditionKey,
        isbn: firstIsbn,
        creator: authors && authors.length > 0 ? authors.join(', ') : undefined,
        authors: authors && authors.length > 0 ? authors : undefined,
        pageCount:
          typeof doc.number_of_pages_median === 'number' && doc.number_of_pages_median > 0
            ? Math.round(doc.number_of_pages_median)
            : undefined,
        languages: doc.language ? dedupeLanguages(doc.language) : [],
        source: 'openlibrary',
        externalId: workKey ? `ol-${workKey}` : `ol-${idx}-${query}`,
        olWorkKey: workKey && /^OL\d+W$/i.test(workKey) ? workKey : undefined,
      };
    });
}

export interface BookCoverLookupResult {
  coverId?: number;
  coverEditionKey?: string;
  isbn?: string;
  olWorkKey?: string;
  posterUrl?: string;
  metaTitle?: string;
  fromCache: boolean;
}

/**
 * Fetches the authoritative title of an Open Library work record (/works/{key}.json).
 */
export async function getOpenLibraryWorkTitle(
  olWorkKey: string,
  signal?: AbortSignal
): Promise<string | null> {
  const cleanKey = parseOpenLibraryWorkKey(olWorkKey);
  if (!cleanKey) return null;
  try {
    const res = await fetchWithTimeout(
      `${CONFIG.OPEN_LIBRARY_BASE_URL}/works/${cleanKey}.json`,
      { signal, headers: { Accept: 'application/json' } },
      CONFIG.REQUEST_TIMEOUT_MS
    );
    if (!res.ok) return null;
    const work = (await res.json()) as OpenLibraryWork;
    const title = work.title?.trim();
    return title || null;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return null;
  }
}

/**
 * Looks up cover_i, cover_edition_key, and first ISBN for an existing book entry
 * by olWorkKey, or via strict resolveBook (field-specific title/author search) when
 * there is no work key. Never uses loose full-text q= for automatic lookups.
 */
export async function lookupOpenLibraryBookCover(
  options: {
    olWorkKey?: string;
    title: string;
    author?: string;
    releaseYear?: string;
    bypassCache?: boolean;
  },
  signal?: AbortSignal
): Promise<BookCoverLookupResult | null> {
  const cleanWorkKey = parseOpenLibraryWorkKey(options.olWorkKey) ?? undefined;
  const cleanTitle = options.title.trim();

  if (!cleanWorkKey && !cleanTitle) return null;

  // Without an exact work key, ALWAYS use the strict field-specific resolver.
  if (!cleanWorkKey) {
    const resolved = await resolveBook({
      title: cleanTitle,
      author: options.author,
      releaseYear: options.releaseYear,
      bypassCache: options.bypassCache,
      signal,
    });
    if (!resolved) return null;
    return {
      coverId: resolved.coverId,
      coverEditionKey: resolved.coverEditionKey,
      isbn: resolved.isbn,
      olWorkKey: resolved.olWorkKey,
      posterUrl: resolved.posterUrl,
      metaTitle: resolved.metaTitle,
      fromCache: Boolean(resolved.fromCache),
    };
  }

  const cacheKey = `work:${cleanWorkKey.toLowerCase()}`;

  if (!options.bypassCache) {
    const cached = await getCachedBookCoverLookup(cacheKey);
    if (cached) {
      return {
        coverId: cached.coverId,
        coverEditionKey: cached.coverEditionKey,
        isbn: cached.isbn,
        olWorkKey: cached.olWorkKey,
        posterUrl: cached.posterUrl,
        fromCache: true,
      };
    }
  }

  let coverId: number | undefined;
  let coverEditionKey: string | undefined;
  let isbn: string | undefined;
  let metaTitle: string | undefined;
  let hadSuccessfulResponse = false;

  try {
    const searchUrl = new URL(CONFIG.OPEN_LIBRARY_SEARCH_URL);
    searchUrl.searchParams.set('q', `key:/works/${cleanWorkKey}`);
    searchUrl.searchParams.set('limit', '1');
    searchUrl.searchParams.set('fields', OPEN_LIBRARY_SEARCH_FIELDS);

    const res = await fetchWithTimeout(
      searchUrl.toString(),
      { signal, headers: { Accept: 'application/json' } },
      CONFIG.REQUEST_TIMEOUT_MS
    );

    if (res.ok) {
      hadSuccessfulResponse = true;
      const data = (await res.json()) as OpenLibraryResponse;
      const doc = data.docs?.[0];
      if (doc) {
        if (doc.title?.trim()) metaTitle = doc.title.trim();
        if (typeof doc.cover_i === 'number' && doc.cover_i > 0) {
          coverId = Math.round(doc.cover_i);
        }
        coverEditionKey = parseEditionKey(doc.cover_edition_key);
        isbn = pickFirstIsbn(doc.isbn);
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
  }

  // Fallback to work endpoint when search doc did not return cover_i or title
  if (!coverId || !metaTitle) {
    try {
      const workRes = await fetchWithTimeout(
        `${CONFIG.OPEN_LIBRARY_BASE_URL}/works/${cleanWorkKey}.json`,
        { signal, headers: { Accept: 'application/json' } },
        CONFIG.REQUEST_TIMEOUT_MS
      );
      if (workRes.ok) {
        hadSuccessfulResponse = true;
        const work = (await workRes.json()) as OpenLibraryWork;
        if (!metaTitle && work.title?.trim()) metaTitle = work.title.trim();
        if (!coverId && Array.isArray(work.covers)) {
          const validCover = work.covers.find((id) => typeof id === 'number' && id > 0);
          if (validCover) coverId = Math.round(validCover);
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
    }
  }

  // Fallback to editions endpoint when verified work still lacks coverId or coverEditionKey
  if (!coverId || !coverEditionKey || !isbn) {
    try {
      const editionsRes = await fetchWithTimeout(
        `${CONFIG.OPEN_LIBRARY_BASE_URL}/works/${cleanWorkKey}/editions.json?limit=20`,
        { signal, headers: { Accept: 'application/json' } },
        CONFIG.REQUEST_TIMEOUT_MS
      );
      if (editionsRes.ok) {
        hadSuccessfulResponse = true;
        const editionsData = (await editionsRes.json()) as OpenLibraryEditionsResponse;
        for (const edition of editionsData.entries ?? []) {
          if (!coverId && Array.isArray(edition.covers)) {
            const validCover = edition.covers.find((id) => typeof id === 'number' && id > 0);
            if (validCover) coverId = Math.round(validCover);
          }
          if (!coverEditionKey) {
            const edKey = parseEditionKey(edition.key);
            if (edKey) coverEditionKey = edKey;
          }
          if (!isbn) {
            const isbn13 = pickFirstIsbn(edition.isbn_13);
            const isbn10 = pickFirstIsbn(edition.isbn_10);
            if (isbn13 || isbn10) isbn = isbn13 ?? isbn10;
          }
          if (coverId && coverEditionKey && isbn) break;
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
    }
  }

  const posterUrl = normalizePosterUrl(buildOpenLibraryCoverUrl(coverId));

  // Only cache when we got actual cover metadata or a clean successful response
  if (coverId || coverEditionKey || isbn || hadSuccessfulResponse) {
    await setCachedBookCoverLookup({
      cacheKey,
      coverId,
      coverEditionKey,
      isbn,
      olWorkKey: cleanWorkKey,
      posterUrl,
    });
  }

  if (!coverId && !coverEditionKey && !isbn) {
    return null;
  }

  return {
    coverId,
    coverEditionKey,
    isbn,
    olWorkKey: cleanWorkKey,
    posterUrl,
    metaTitle,
    fromCache: false,
  };
}

/**
 * Lightweight page-count lookup for existing books with an olWorkKey:
 * checks number_of_pages_median from search, falling back to the first
 * edition with number_of_pages from /works/{key}/editions.json.
 */
export async function lookupOpenLibraryPageCount(
  olWorkKey: string,
  signal?: AbortSignal
): Promise<number | null> {
  const cleanKey = parseOpenLibraryWorkKey(olWorkKey);
  if (!cleanKey) return null;

  try {
    const searchUrl = new URL(CONFIG.OPEN_LIBRARY_SEARCH_URL);
    searchUrl.searchParams.set('q', `key:/works/${cleanKey}`);
    searchUrl.searchParams.set('limit', '1');
    searchUrl.searchParams.set('fields', 'number_of_pages_median');

    const searchRes = await fetchWithTimeout(
      searchUrl.toString(),
      { signal, headers: { Accept: 'application/json' } },
      CONFIG.REQUEST_TIMEOUT_MS
    );
    if (searchRes.ok) {
      const data = (await searchRes.json()) as OpenLibraryResponse;
      const median = data.docs?.[0]?.number_of_pages_median;
      if (typeof median === 'number' && median > 0 && Number.isFinite(median)) {
        return Math.round(median);
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
  }

  try {
    const editionsRes = await fetchWithTimeout(
      `${CONFIG.OPEN_LIBRARY_BASE_URL}/works/${cleanKey}/editions.json?limit=20`,
      { signal, headers: { Accept: 'application/json' } },
      CONFIG.REQUEST_TIMEOUT_MS
    );
    if (editionsRes.ok) {
      const editionsData = (await editionsRes.json()) as OpenLibraryEditionsResponse;
      for (const edition of editionsData.entries ?? []) {
        if (
          typeof edition.number_of_pages === 'number' &&
          edition.number_of_pages > 0 &&
          Number.isFinite(edition.number_of_pages)
        ) {
          return Math.round(edition.number_of_pages);
        }
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
  }

  return null;
}

export async function getOpenLibraryBookDetails(
  externalId: string,
  fallbackTitle?: string,
  signal?: AbortSignal,
  fallbackAuthor?: string,
  fallbackReleaseYear?: string
): Promise<NormalizedMediaItem | null> {
  let workKey = parseOpenLibraryWorkKey(externalId);
  let title = fallbackTitle?.trim() || 'Untitled';
  let posterUrl: string | undefined;
  let coverId: number | undefined;
  let coverEditionKey: string | undefined;
  let releaseYear: string | undefined;
  let authors: string[] | undefined;
  let pageCount: number | undefined;
  let languages: string[] = [];
  let description: string | undefined;
  let publisher: string | undefined;
  let isbn: string | undefined;
  let subjects: string[] | undefined;
  let olRating: number | undefined;
  let olRatingCount: number | undefined;

  // Step 1: If we have an exact workKey, fetch its search doc.
  // If we do NOT have a workKey, ALWAYS use strict resolveBook (never loose q=).
  if (workKey) {
    try {
      const searchUrl = new URL(CONFIG.OPEN_LIBRARY_SEARCH_URL);
      searchUrl.searchParams.set('q', `key:/works/${workKey}`);
      searchUrl.searchParams.set('limit', '1');
      searchUrl.searchParams.set('fields', OPEN_LIBRARY_SEARCH_FIELDS);
      const res = await fetchWithTimeout(
        searchUrl.toString(),
        { signal, headers: { Accept: 'application/json' } },
        8000
      );
      if (res.ok) {
        const data = (await res.json()) as OpenLibraryResponse;
        const doc = data.docs?.[0];
        if (doc) {
          if (doc.title) title = doc.title;
          if (typeof doc.cover_i === 'number' && doc.cover_i > 0) {
            coverId = Math.round(doc.cover_i);
            posterUrl = buildOpenLibraryCoverUrl(coverId);
          }
          coverEditionKey = parseEditionKey(doc.cover_edition_key);
          isbn = pickFirstIsbn(doc.isbn);
          releaseYear = doc.first_publish_year ? String(doc.first_publish_year) : undefined;
          if (Array.isArray(doc.author_name) && doc.author_name.length > 0) {
            authors = doc.author_name.map((a) => a.trim()).filter(Boolean);
          }
          if (typeof doc.number_of_pages_median === 'number' && doc.number_of_pages_median > 0) {
            pageCount = Math.round(doc.number_of_pages_median);
          }
          if (doc.language && doc.language.length > 0) {
            languages = dedupeLanguages(doc.language);
          }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
    }
  } else if (fallbackTitle?.trim()) {
    const resolved = await resolveBook({
      title: fallbackTitle.trim(),
      author: fallbackAuthor,
      releaseYear: fallbackReleaseYear,
      signal,
    });
    if (!resolved) {
      // Strict resolver rejected all candidates — stay unresolved, return nothing
      return null;
    }
    workKey = resolved.olWorkKey;
    title = resolved.title;
    coverId = resolved.coverId;
    coverEditionKey = resolved.coverEditionKey;
    isbn = resolved.isbn;
    posterUrl = resolved.posterUrl;
    releaseYear = resolved.releaseYear;
    authors = resolved.authors;
    pageCount = resolved.pageCount;
    languages = resolved.languages;
  } else {
    return null;
  }

  if (workKey) {
    // Step 2: Fetch /works/{key}.json, /works/{key}/editions.json?limit=20, and /works/{key}/ratings.json in parallel
    const [workRes, editionsRes, ratingsRes] = await Promise.all([
      fetchWithTimeout(
        `${CONFIG.OPEN_LIBRARY_BASE_URL}/works/${workKey}.json`,
        { signal, headers: { Accept: 'application/json' } },
        8000
      ).catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        return null;
      }),
      fetchWithTimeout(
        `${CONFIG.OPEN_LIBRARY_BASE_URL}/works/${workKey}/editions.json?limit=20`,
        { signal, headers: { Accept: 'application/json' } },
        8000
      ).catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        return null;
      }),
      fetchWithTimeout(
        `${CONFIG.OPEN_LIBRARY_BASE_URL}/works/${workKey}/ratings.json`,
        { signal, headers: { Accept: 'application/json' } },
        8000
      ).catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        return null;
      }),
    ]);

    if (workRes && workRes.ok) {
      const work = (await workRes.json()) as OpenLibraryWork;
      if (work.title && title === 'Untitled') title = work.title;
      description = extractOpenLibraryDescription(work.description);
      subjects = pickTopSubjects(work.subjects);
      if (!releaseYear && work.first_publish_date) {
        releaseYear = extractYear(work.first_publish_date);
      }
      if (!coverId && Array.isArray(work.covers)) {
        const validCover = work.covers.find((id) => typeof id === 'number' && id > 0);
        if (validCover) {
          coverId = Math.round(validCover);
          posterUrl = buildOpenLibraryCoverUrl(coverId);
        }
      }

      // Resolve author names if search doc didn't return them
      if ((!authors || authors.length === 0) && Array.isArray(work.authors)) {
        const authorKeys = work.authors
          .map((item) => item.author?.key)
          .filter((k): k is string => Boolean(k))
          .slice(0, 3);
        const resolvedAuthors: string[] = [];
        await Promise.all(
          authorKeys.map(async (key) => {
            try {
              const aRes = await fetchWithTimeout(
                `${CONFIG.OPEN_LIBRARY_BASE_URL}${key}.json`,
                { signal, headers: { Accept: 'application/json' } },
                6000
              );
              if (aRes.ok) {
                const aData = (await aRes.json()) as OpenLibraryAuthor;
                if (aData.name?.trim()) resolvedAuthors.push(aData.name.trim());
              }
            } catch {
              // Ignore individual author lookup failure
            }
          })
        );
        if (resolvedAuthors.length > 0) authors = resolvedAuthors;
      }
    }

    if (editionsRes && editionsRes.ok) {
      const editionsData = (await editionsRes.json()) as OpenLibraryEditionsResponse;
      for (const edition of editionsData.entries ?? []) {
        if (
          !pageCount &&
          typeof edition.number_of_pages === 'number' &&
          edition.number_of_pages > 0
        ) {
          pageCount = Math.round(edition.number_of_pages);
        }
        if (!publisher && Array.isArray(edition.publishers) && edition.publishers[0]?.trim()) {
          publisher = edition.publishers[0].trim();
        }
        if (!isbn) {
          const isbn13 = pickFirstIsbn(edition.isbn_13);
          const isbn10 = pickFirstIsbn(edition.isbn_10);
          if (isbn13 || isbn10) isbn = isbn13 ?? isbn10;
        }
        if (!coverEditionKey) {
          const edKey = parseEditionKey(edition.key);
          if (edKey) coverEditionKey = edKey;
        }
        if (!coverId && Array.isArray(edition.covers)) {
          const validCover = edition.covers.find((id) => typeof id === 'number' && id > 0);
          if (validCover) {
            coverId = Math.round(validCover);
            posterUrl = buildOpenLibraryCoverUrl(coverId);
          }
        }
        if (languages.length === 0 && Array.isArray(edition.languages)) {
          const codes = edition.languages
            .map((l) => l.key?.replace(/^\/languages\//, '') ?? '')
            .filter(Boolean);
          languages = dedupeLanguages(codes);
        }
        if (pageCount && publisher && isbn && coverId && coverEditionKey && languages.length > 0) {
          break;
        }
      }
    }

    if (ratingsRes && ratingsRes.ok) {
      const ratingsData = (await ratingsRes.json()) as OpenLibraryRatingsResponse;
      const avg = ratingsData.summary?.average;
      const count = ratingsData.summary?.count;
      if (typeof avg === 'number' && Number.isFinite(avg) && avg > 0) {
        olRating = Math.round(avg * 10) / 10;
      }
      if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
        olRatingCount = Math.round(count);
      }
    }
  }

  // Cache cover metadata so subsequent cover fixes don't re-request
  if (workKey) {
    await setCachedBookCoverLookup({
      cacheKey: `work:${workKey.toLowerCase()}`,
      coverId,
      coverEditionKey,
      isbn: sanitizeIsbn(isbn),
      olWorkKey: workKey,
      posterUrl: normalizePosterUrl(posterUrl),
    });
  }

  const hasAny =
    Boolean(coverId) ||
    Boolean(coverEditionKey) ||
    Boolean(posterUrl) ||
    Boolean(releaseYear) ||
    Boolean(authors?.length) ||
    Boolean(pageCount) ||
    languages.length > 0 ||
    Boolean(description) ||
    Boolean(publisher) ||
    Boolean(isbn) ||
    Boolean(subjects?.length) ||
    Boolean(olRating);

  if (!hasAny) return null;

  return {
    title,
    releaseYear,
    posterUrl: normalizePosterUrl(posterUrl),
    coverId,
    coverEditionKey,
    creator: authors && authors.length > 0 ? authors.join(', ') : undefined,
    authors: authors && authors.length > 0 ? authors : undefined,
    pageCount,
    languages,
    source: 'openlibrary',
    externalId: workKey ? `ol-${workKey}` : externalId,
    olWorkKey: workKey ?? undefined,
    description,
    publisher,
    isbn: sanitizeIsbn(isbn),
    subjects,
    olRating,
    olRatingCount,
  };
}
