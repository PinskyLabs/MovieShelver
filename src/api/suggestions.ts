import { CONFIG } from '../config';
import type {
  ConnectionCheckItem,
  EntryDetails,
  EntryType,
  ProviderId,
  Suggestion,
} from '../types';
import {
  getCachedBookDetails,
  getMostRecentBookEntry,
  setCachedBookDetails,
} from '../db';
import { probeBookCover } from '../utils/bookCover';
import { fetchArtworkUrlAsDataUrl } from '../utils/shareCard';
import {
  getOmdbDetailsByImdbId,
  lookupOmdbByTitle,
  parseOmdbImdbId,
  parseQueryAndYearHint,
  searchOmdb,
} from './providers/omdb';
import {
  getOpenLibraryBookDetails,
  searchOpenLibraryBooks,
} from './providers/openlibrary';
import {
  fetchWithTimeout,
  ProviderAuthError,
  ProviderLimitError,
  type NormalizedMediaItem,
} from './providers/types';

export const OMDB_MISSING_KEY_MESSAGE =
  'OMDb key missing, movie and TV suggestions are unavailable';

export const OMDB_LIMIT_REACHED_MESSAGE =
  'Daily OMDb limit reached, try again tomorrow. You can still save with a custom name.';

export interface SuggestionResult {
  suggestions: Suggestion[];
  provider: ProviderId;
  tooShort?: boolean;
  error?: 'offline' | 'omdb_key' | 'omdb_limit' | 'request_failed';
  message?: string;
}

export function getProviderLabel(provider: ProviderId | 'manual'): string {
  switch (provider) {
    case 'omdb':
      return 'OMDb';
    case 'openlibrary':
      return 'Open Library';
    case 'manual':
      return 'Manual';
  }
}

function toSuggestion(item: NormalizedMediaItem): Suggestion {
  return {
    externalId: item.externalId,
    source: item.source,
    title: item.title,
    posterUrl: item.posterUrl,
    releaseYear: item.releaseYear,
    creator: item.creator,
    runtimeMinutes: item.runtimeMinutes,
    totalSeasons: item.totalSeasons,
    totalEpisodes: item.totalEpisodes,
    pageCount: item.pageCount,
    languages: item.languages.length > 0 ? item.languages : undefined,
    imdbId: item.imdbId,
    olWorkKey: item.olWorkKey,
    coverId: item.coverId,
    coverEditionKey: item.coverEditionKey,
    isbn: item.isbn,
  };
}

function toEntryDetails(item: NormalizedMediaItem): EntryDetails {
  return {
    title: item.title,
    metaTitle: item.title,
    posterUrl: item.posterUrl,
    releaseYear: item.releaseYear,
    creator: item.creator,
    runtimeMinutes: item.runtimeMinutes,
    totalSeasons: item.totalSeasons,
    totalEpisodes: item.totalEpisodes,
    pageCount: item.pageCount,
    languages: item.languages.length > 0 ? item.languages : undefined,
    source: item.source,
    externalId: item.externalId,
    imdbId: item.imdbId,
    plot: item.plot,
    director: item.director,
    writers: item.writers,
    actors: item.actors,
    genres: item.genres,
    imdbRating: item.imdbRating,
    imdbVotes: item.imdbVotes,
    description: item.description,
    publisher: item.publisher,
    isbn: item.isbn,
    coverId: item.coverId,
    coverEditionKey: item.coverEditionKey,
    subjects: item.subjects,
    olRating: item.olRating,
    olRatingCount: item.olRatingCount,
    authors: item.authors,
    olWorkKey: item.olWorkKey,
  };
}

export async function fetchSuggestions(
  type: EntryType,
  rawQuery: string,
  signal?: AbortSignal
): Promise<SuggestionResult> {
  const trimmed = rawQuery.trim();
  const provider: ProviderId = type === 'book' ? 'openlibrary' : 'omdb';

  if (!trimmed) {
    return { suggestions: [], provider };
  }

  // OMDb movies & TV require a key and at least 3 characters
  if (type !== 'book') {
    if (!CONFIG.OMDB_API_KEY) {
      return {
        suggestions: [],
        provider: 'omdb',
        error: 'omdb_key',
        message: OMDB_MISSING_KEY_MESSAGE,
      };
    }

    const { query } = parseQueryAndYearHint(trimmed);
    if (query.length < CONFIG.OMDB_MIN_QUERY_LENGTH) {
      return {
        suggestions: [],
        provider: 'omdb',
        tooShort: true,
      };
    }
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      suggestions: [],
      provider,
      error: 'offline',
      message: 'You are offline. You can still save this title manually.',
    };
  }

  if (type === 'book') {
    try {
      const items = await searchOpenLibraryBooks(trimmed, signal);
      return {
        suggestions: items.map(toSuggestion),
        provider: 'openlibrary',
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      return {
        suggestions: [],
        provider: 'openlibrary',
        error: 'request_failed',
        message: 'Could not reach Open Library right now. You can still save manually.',
      };
    }
  }

  try {
    const items = await searchOmdb(trimmed, type, signal);
    return {
      suggestions: items.map(toSuggestion),
      provider: 'omdb',
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;

    if (err instanceof ProviderLimitError) {
      return {
        suggestions: [],
        provider: 'omdb',
        error: 'omdb_limit',
        message: OMDB_LIMIT_REACHED_MESSAGE,
      };
    }
    if (err instanceof ProviderAuthError) {
      return {
        suggestions: [],
        provider: 'omdb',
        error: 'omdb_key',
        message: OMDB_MISSING_KEY_MESSAGE,
      };
    }
    return {
      suggestions: [],
      provider: 'omdb',
      error: 'request_failed',
      message: 'Could not reach OMDb right now. You can still save manually.',
    };
  }
}

export interface FetchDetailsOptions {
  imdbId?: string;
  olWorkKey?: string;
  author?: string;
  bypassCache?: boolean;
}

/**
 * Fetches rich metadata from OMDb (movies & TV, cached in IndexedDB by imdbId)
 * or Open Library (books: work, editions limit=20, ratings).
 */
export async function fetchEntryDetails(
  type: EntryType,
  externalId: string,
  fallbackTitle?: string,
  signal?: AbortSignal,
  releaseYear?: string,
  options: FetchDetailsOptions = {}
): Promise<EntryDetails | null> {
  if (type === 'book') {
    const rawKey = options.olWorkKey?.trim() || externalId.trim();
    const normalizedWorkKey = rawKey
      .replace(/^ol-/i, '')
      .replace(/^\/?works\//i, '')
      .trim();
    const hasWorkKey = /^OL\d+W$/i.test(normalizedWorkKey);

    if (hasWorkKey && !options.bypassCache) {
      const cached = await getCachedBookDetails(normalizedWorkKey);
      if (cached) return cached;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
    const targetId = hasWorkKey ? `ol-${normalizedWorkKey}` : externalId;
    if (!targetId.trim() && !fallbackTitle?.trim()) return null;
    const item = await getOpenLibraryBookDetails(
      targetId,
      fallbackTitle,
      signal,
      options.author,
      releaseYear
    );
    if (!item) return null;
    const details = toEntryDetails(item);
    if (details.olWorkKey) {
      await setCachedBookDetails(details.olWorkKey, details);
    }
    return details;
  }

  // Movies & TV: OMDb only (check IndexedDB cache first unless bypassing)
  const imdbId = options.imdbId?.trim() || parseOmdbImdbId(externalId) || undefined;
  if (imdbId) {
    const cached = await getOmdbDetailsByImdbId(imdbId, signal, {
      bypassCache: options.bypassCache,
    });
    if (cached) return cached;
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  if (!CONFIG.OMDB_API_KEY) return null;

  if (fallbackTitle?.trim()) {
    return lookupOmdbByTitle(type, fallbackTitle, releaseYear, signal);
  }

  return null;
}

function testLoadImage(url: string, timeoutMs = 8000): Promise<{ ok: boolean; detail: string }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    let settled = false;

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, detail: 'Timed out loading image.' });
    }, timeoutMs);

    img.onload = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (img.naturalWidth <= 1 || img.naturalHeight <= 1) {
        resolve({ ok: false, detail: 'Image returned an empty 1×1 placeholder.' });
      } else {
        resolve({ ok: true, detail: `Loaded ${img.naturalWidth}×${img.naturalHeight}px.` });
      }
    };

    img.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve({ ok: false, detail: 'Image failed to load.' });
    };

    img.src = url;
  });
}

export async function runConnectionTests(): Promise<ConnectionCheckItem[]> {
  const results: ConnectionCheckItem[] = [];
  let omdbPosterUrl: string | undefined;
  let firstDuneBook: NormalizedMediaItem | undefined;

  // 1. OMDb detail check (The Shawshank Redemption: tt0111161)
  if (!CONFIG.OMDB_API_KEY) {
    results.push({
      id: 'omdb-detail',
      label: 'OMDb details (tt0111161)',
      status: 'fail',
      detail: OMDB_MISSING_KEY_MESSAGE,
    });
  } else {
    try {
      const detail = await getOmdbDetailsByImdbId('tt0111161', undefined, {
        bypassCache: true,
      });
      if (detail) {
        omdbPosterUrl = detail.posterUrl;
        results.push({
          id: 'omdb-detail',
          label: 'OMDb details (tt0111161)',
          status: 'pass',
          detail: `"${detail.title ?? 'The Shawshank Redemption'}" · ${detail.runtimeMinutes ?? '?'} min · IMDb ${detail.imdbRating ?? 'N/A'}.`,
        });
      } else {
        results.push({
          id: 'omdb-detail',
          label: 'OMDb details (tt0111161)',
          status: 'fail',
          detail: 'OMDb returned no details for tt0111161.',
        });
      }
    } catch (err) {
      results.push({
        id: 'omdb-detail',
        label: 'OMDb details (tt0111161)',
        status: 'fail',
        detail: err instanceof Error ? err.message : 'OMDb request failed.',
      });
    }
  }

  // 2. Open Library search, works, and ratings checks
  try {
    const books = await searchOpenLibraryBooks('dune');
    const first = books[0];
    firstDuneBook = first;
    results.push({
      id: 'openlibrary-search',
      label: 'Open Library search ("dune")',
      status: 'pass',
      detail: first ? `Found "${first.title}".` : 'Reachable (0 results).',
    });
  } catch (err) {
    results.push({
      id: 'openlibrary-search',
      label: 'Open Library search ("dune")',
      status: 'fail',
      detail: err instanceof Error ? err.message : 'Open Library request failed.',
    });
  }

  try {
    const workRes = await fetchWithTimeout(
      `${CONFIG.OPEN_LIBRARY_BASE_URL}/works/OL893415W.json`,
      { headers: { Accept: 'application/json' } },
      CONFIG.REQUEST_TIMEOUT_MS
    );
    if (!workRes.ok) {
      results.push({
        id: 'openlibrary-works',
        label: 'Open Library works (OL893415W)',
        status: 'fail',
        detail: `HTTP ${workRes.status} from Open Library works endpoint.`,
      });
    } else {
      const workData = (await workRes.json()) as { title?: string; subjects?: string[] };
      results.push({
        id: 'openlibrary-works',
        label: 'Open Library works (OL893415W)',
        status: 'pass',
        detail: `OK ("${workData.title ?? 'Dune'}", ${workData.subjects?.length ?? 0} subjects).`,
      });
    }
  } catch (err) {
    results.push({
      id: 'openlibrary-works',
      label: 'Open Library works (OL893415W)',
      status: 'fail',
      detail: err instanceof Error ? err.message : 'Open Library works request failed.',
    });
  }

  try {
    const ratingsRes = await fetchWithTimeout(
      `${CONFIG.OPEN_LIBRARY_BASE_URL}/works/OL893415W/ratings.json`,
      { headers: { Accept: 'application/json' } },
      CONFIG.REQUEST_TIMEOUT_MS
    );
    if (!ratingsRes.ok) {
      results.push({
        id: 'openlibrary-ratings',
        label: 'Open Library ratings (OL893415W)',
        status: 'fail',
        detail: `HTTP ${ratingsRes.status} from Open Library ratings endpoint.`,
      });
    } else {
      const ratingsData = (await ratingsRes.json()) as {
        summary?: { average?: number | null; count?: number | null };
      };
      const avg = ratingsData.summary?.average;
      const count = ratingsData.summary?.count;
      results.push({
        id: 'openlibrary-ratings',
        label: 'Open Library ratings (OL893415W)',
        status: 'pass',
        detail:
          typeof avg === 'number'
            ? `OK (${avg.toFixed(1)} / 5 from ${count ?? 0} ratings).`
            : 'Reachable (no rating summary).',
      });
    }
  } catch (err) {
    results.push({
      id: 'openlibrary-ratings',
      label: 'Open Library ratings (OL893415W)',
      status: 'fail',
      detail: err instanceof Error ? err.message : 'Open Library ratings request failed.',
    });
  }

  // 3. Image-load checks for OMDb poster and Open Library cover
  if (omdbPosterUrl) {
    const omdbImgCheck = await testLoadImage(omdbPosterUrl);
    results.push({
      id: 'omdb-image',
      label: 'OMDb poster image',
      status: omdbImgCheck.ok ? 'pass' : 'fail',
      detail: omdbImgCheck.detail,
    });
  } else {
    results.push({
      id: 'omdb-image',
      label: 'OMDb poster image',
      status: 'fail',
      detail: CONFIG.OMDB_API_KEY
        ? 'No poster URL returned from OMDb check.'
        : 'Skipped (OMDb key missing).',
    });
  }

  // 3b. Open Library cover check: first result for "dune" using shared BookCover fallback logic
  if (firstDuneBook) {
    const duneProbe = await probeBookCover({
      coverId: firstDuneBook.coverId,
      coverEditionKey: firstDuneBook.coverEditionKey,
      isbn: firstDuneBook.isbn,
      posterUrl: firstDuneBook.posterUrl,
    });
    results.push({
      id: 'openlibrary-dune-cover',
      label: `Book cover: "${firstDuneBook.title}" (first "dune" result)`,
      status: duneProbe.ok ? 'pass' : 'fail',
      detail: duneProbe.detail,
    });
  } else {
    results.push({
      id: 'openlibrary-dune-cover',
      label: 'Book cover: first "dune" result',
      status: 'fail',
      detail: 'Skipped (Open Library "dune" search returned no results).',
    });
  }

  // 3c. Open Library cover check: most recently saved book (if any) using shared BookCover fallback logic
  const recentBook = await getMostRecentBookEntry();
  if (recentBook) {
    const recentProbe = await probeBookCover({
      coverId: recentBook.coverId,
      coverEditionKey: recentBook.coverEditionKey,
      isbn: recentBook.isbn,
      posterUrl: recentBook.posterUrl,
    });
    results.push({
      id: 'openlibrary-recent-cover',
      label: `Book cover: "${recentBook.title}" (most recent saved book)`,
      status: recentProbe.ok ? 'pass' : 'fail',
      detail: recentProbe.detail,
    });
  } else {
    results.push({
      id: 'openlibrary-recent-cover',
      label: 'Book cover: most recent saved book',
      status: 'pass',
      detail: 'No saved books yet to test.',
    });
  }

  // 4. Share card artwork fetch test (reports direct, proxy, or failed)
  const shareProbeUrl = omdbPosterUrl || firstDuneBook?.posterUrl || '';
  if (shareProbeUrl) {
    const shareArtResult = await fetchArtworkUrlAsDataUrl(shareProbeUrl, {
      bypassCache: true,
    });
    results.push({
      id: 'share-card-artwork',
      label: 'Share card artwork',
      status: shareArtResult.dataUrl ? 'pass' : 'fail',
      detail:
        shareArtResult.method === 'direct'
          ? `OK via direct fetch (${shareProbeUrl}).`
          : shareArtResult.method === 'proxy'
            ? `OK via proxy fallback (images.weserv.nl) for ${shareProbeUrl}.`
            : `Failed to fetch artwork as a data URL (${shareProbeUrl}).`,
    });
  } else {
    results.push({
      id: 'share-card-artwork',
      label: 'Share card artwork',
      status: 'fail',
      detail: 'Skipped (no poster URL returned by OMDb or Open Library checks).',
    });
  }

  // 5. Feedback key presence check (yes/no only; never reveal value)
  results.push({
    id: 'feedback-key',
    label: 'Feedback form key (Web3Forms)',
    status: CONFIG.WEB3FORMS_KEY ? 'pass' : 'fail',
    detail: CONFIG.WEB3FORMS_KEY
      ? 'Set (yes — ready to send feedback).'
      : 'Not set (no — add VITE_WEB3FORMS_KEY to enable feedback).',
  });

  return results;
}
