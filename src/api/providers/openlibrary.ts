import { CONFIG } from '../../config';
import { dedupeLanguages, normalizePosterUrl } from '../../utils/format';
import { extractYear, fetchWithTimeout, type NormalizedMediaItem } from './types';

interface OpenLibraryDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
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
  if (!coverId || coverId <= 0) return undefined;
  return `${CONFIG.OPEN_LIBRARY_COVER_URL}/${coverId}-M.jpg?default=false`;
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

function extractOpenLibraryDescription(
  raw?: string | { value?: string }
): string | undefined {
  const text = typeof raw === 'string' ? raw : raw?.value;
  if (!text) return undefined;
  const cleaned = text.trim();
  if (!cleaned) return undefined;
  // Strip trailing Open Library markdown separator blocks if present (e.g. "---\r\nContains:")
  return cleaned;
}

function pickTopSubjects(subjects?: string[]): string[] | undefined {
  if (!Array.isArray(subjects) || subjects.length === 0) return undefined;
  const seen = new Set<string>();
  const picked: string[] = [];
  for (const raw of subjects) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    // Skip overly long/cataloging-style subjects containing "--"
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
  url.searchParams.set(
    'fields',
    'key,title,author_name,first_publish_year,cover_i,number_of_pages_median,language'
  );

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

      return {
        title: doc.title ?? 'Untitled',
        releaseYear: doc.first_publish_year ? String(doc.first_publish_year) : undefined,
        posterUrl: buildOpenLibraryCoverUrl(doc.cover_i),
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

export async function getOpenLibraryBookDetails(
  externalId: string,
  fallbackTitle?: string,
  signal?: AbortSignal
): Promise<NormalizedMediaItem | null> {
  let workKey = parseOpenLibraryWorkKey(externalId);
  let title = fallbackTitle?.trim() || 'Untitled';
  let posterUrl: string | undefined;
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

  // Step 1: Search doc for median pages, languages, authors, cover, and workKey rescue
  const searchQuery = workKey ? `key:/works/${workKey}` : fallbackTitle?.trim();
  if (searchQuery) {
    try {
      const searchUrl = new URL(CONFIG.OPEN_LIBRARY_SEARCH_URL);
      searchUrl.searchParams.set('q', searchQuery);
      searchUrl.searchParams.set('limit', '1');
      searchUrl.searchParams.set(
        'fields',
        'key,title,author_name,first_publish_year,cover_i,number_of_pages_median,language'
      );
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
          if (!workKey && doc.key) {
            workKey = parseOpenLibraryWorkKey(doc.key);
          }
          posterUrl = buildOpenLibraryCoverUrl(doc.cover_i);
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
      if (!posterUrl && Array.isArray(work.covers) && work.covers[0] && work.covers[0] > 0) {
        posterUrl = buildOpenLibraryCoverUrl(work.covers[0]);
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
          const isbn13 = edition.isbn_13?.find((i) => i.trim().length > 0)?.trim();
          const isbn10 = edition.isbn_10?.find((i) => i.trim().length > 0)?.trim();
          if (isbn13 || isbn10) isbn = isbn13 ?? isbn10;
        }
        if (
          !posterUrl &&
          Array.isArray(edition.covers) &&
          edition.covers[0] &&
          edition.covers[0] > 0
        ) {
          posterUrl = buildOpenLibraryCoverUrl(edition.covers[0]);
        }
        if (languages.length === 0 && Array.isArray(edition.languages)) {
          const codes = edition.languages
            .map((l) => l.key?.replace(/^\/languages\//, '') ?? '')
            .filter(Boolean);
          languages = dedupeLanguages(codes);
        }
        if (pageCount && publisher && isbn && posterUrl && languages.length > 0) break;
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

  const hasAny =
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
    creator: authors && authors.length > 0 ? authors.join(', ') : undefined,
    authors: authors && authors.length > 0 ? authors : undefined,
    pageCount,
    languages,
    source: 'openlibrary',
    externalId: workKey ? `ol-${workKey}` : externalId,
    olWorkKey: workKey ?? undefined,
    description,
    publisher,
    isbn,
    subjects,
    olRating,
    olRatingCount,
  };
}
