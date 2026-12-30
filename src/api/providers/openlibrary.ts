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
  covers?: number[];
  first_publish_date?: string;
}

interface OpenLibraryEdition {
  number_of_pages?: number;
  covers?: number[];
  languages?: Array<{ key?: string }>;
}

interface OpenLibraryEditionsResponse {
  entries?: OpenLibraryEdition[];
}

export function buildOpenLibraryCoverUrl(coverId?: number): string | undefined {
  if (!coverId || coverId <= 0) return undefined;
  return `${CONFIG.OPEN_LIBRARY_COVER_URL}/${coverId}-M.jpg?default=false`;
}

export function parseOpenLibraryWorkKey(externalId: string): string | null {
  const trimmed = externalId.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('ol-')) {
    const key = trimmed.slice(3).replace(/^\/?works\//, '');
    return key ? key : null;
  }
  const worksMatch = /^\/?works\/([A-Za-z0-9]+)$/.exec(trimmed);
  if (worksMatch) return worksMatch[1];
  if (/^OL\d+W$/i.test(trimmed)) return trimmed;
  return null;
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
    .map((doc, idx) => ({
      title: doc.title ?? 'Untitled',
      releaseYear: doc.first_publish_year ? String(doc.first_publish_year) : undefined,
      posterUrl: buildOpenLibraryCoverUrl(doc.cover_i),
      creator: doc.author_name && doc.author_name.length > 0 ? doc.author_name[0] : undefined,
      pageCount:
        typeof doc.number_of_pages_median === 'number' && doc.number_of_pages_median > 0
          ? Math.round(doc.number_of_pages_median)
          : undefined,
      languages: doc.language ? dedupeLanguages(doc.language) : [],
      source: 'openlibrary',
      externalId: doc.key ? `ol-${doc.key.replace(/^\/works\//, '')}` : `ol-${idx}-${query}`,
    }));
}

export async function getOpenLibraryBookDetails(
  externalId: string,
  fallbackTitle?: string,
  signal?: AbortSignal
): Promise<NormalizedMediaItem | null> {
  const workKey = parseOpenLibraryWorkKey(externalId);
  let title = fallbackTitle?.trim() || 'Untitled';
  let posterUrl: string | undefined;
  let releaseYear: string | undefined;
  let creator: string | undefined;
  let pageCount: number | undefined;
  let languages: string[] = [];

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
          posterUrl = buildOpenLibraryCoverUrl(doc.cover_i);
          releaseYear = doc.first_publish_year ? String(doc.first_publish_year) : undefined;
          creator = doc.author_name?.[0];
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

  if (workKey && (!posterUrl || !releaseYear)) {
    try {
      const workRes = await fetchWithTimeout(
        `${CONFIG.OPEN_LIBRARY_BASE_URL}/works/${workKey}.json`,
        { signal, headers: { Accept: 'application/json' } },
        8000
      );
      if (workRes.ok) {
        const work = (await workRes.json()) as OpenLibraryWork;
        if (work.title && title === 'Untitled') title = work.title;
        if (!posterUrl && Array.isArray(work.covers) && work.covers[0] && work.covers[0] > 0) {
          posterUrl = buildOpenLibraryCoverUrl(work.covers[0]);
        }
        if (!releaseYear && work.first_publish_date) {
          releaseYear = extractYear(work.first_publish_date);
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
    }
  }

  if (workKey && (!pageCount || !posterUrl || languages.length === 0)) {
    try {
      const editionsRes = await fetchWithTimeout(
        `${CONFIG.OPEN_LIBRARY_BASE_URL}/works/${workKey}/editions.json?limit=10`,
        { signal, headers: { Accept: 'application/json' } },
        8000
      );
      if (editionsRes.ok) {
        const editionsData = (await editionsRes.json()) as OpenLibraryEditionsResponse;
        for (const edition of editionsData.entries ?? []) {
          if (
            !pageCount &&
            typeof edition.number_of_pages === 'number' &&
            edition.number_of_pages > 0
          ) {
            pageCount = Math.round(edition.number_of_pages);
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
          if (pageCount && posterUrl && languages.length > 0) break;
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
    }
  }

  if (!posterUrl && !releaseYear && !creator && !pageCount && languages.length === 0) {
    return null;
  }

  return {
    title,
    releaseYear,
    posterUrl: normalizePosterUrl(posterUrl),
    creator,
    pageCount,
    languages,
    source: 'openlibrary',
    externalId: workKey ? `ol-${workKey}` : externalId,
  };
}
