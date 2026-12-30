import { CONFIG } from '../config';
import type {
  ConnectionCheckItem,
  EntryDetails,
  EntryType,
  ProviderId,
  Suggestion,
} from '../types';
import {
  getActiveProviders,
  isTmdbBreakerOpen,
  recordTmdbFailure,
  recordTmdbSuccess,
} from './providers/circuitBreaker';
import { getOmdbMovieDetails, parseOmdbImdbId, searchOmdbMovies } from './providers/omdb';
import {
  getOpenLibraryBookDetails,
  searchOpenLibraryBooks,
} from './providers/openlibrary';
import {
  buildTmdbPosterUrl,
  buildTmdbRequest,
  getTmdbMovieDetails,
  getTmdbTvDetails,
  parseTmdbNumericId,
  searchTmdbMovies,
  searchTmdbTv,
} from './providers/tmdb';
import {
  getTvMazeShowDetails,
  parseTvMazeId,
  searchTvMazeShows,
} from './providers/tvmaze';
import {
  fetchWithTimeout,
  ProviderAuthError,
  ProviderNetworkError,
  type NormalizedMediaItem,
} from './providers/types';

export { getActiveProviders, isTmdbBreakerOpen, resetTmdbBreaker } from './providers/circuitBreaker';

export const TMDB_UNAVAILABLE_MESSAGE =
  'TMDB key missing or invalid, movie and TV suggestions are unavailable';

export interface SuggestionResult {
  suggestions: Suggestion[];
  activeProvider: ProviderId;
  usedFallback: boolean;
  error?: 'offline' | 'tmdb_key' | 'request_failed';
  message?: string;
}

export function getProviderLabel(provider: ProviderId | 'manual'): string {
  switch (provider) {
    case 'tmdb':
      return 'TMDB';
    case 'omdb':
      return 'OMDb';
    case 'tvmaze':
      return 'TVMaze';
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
  };
}

function toEntryDetails(item: NormalizedMediaItem): EntryDetails {
  return {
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
  };
}

function pickBestTitleMatch(
  items: NormalizedMediaItem[],
  queryTitle: string,
  releaseYear?: string
): NormalizedMediaItem | null {
  if (items.length === 0) return null;
  const target = queryTitle.trim().toLowerCase();
  const exactYear = releaseYear
    ? items.find(
        (item) =>
          item.title.trim().toLowerCase() === target && item.releaseYear === releaseYear
      )
    : undefined;
  if (exactYear) return exactYear;

  const exactTitle = items.find((item) => item.title.trim().toLowerCase() === target);
  if (exactTitle) return exactTitle;

  const sameYear = releaseYear ? items.find((item) => item.releaseYear === releaseYear) : undefined;
  return sameYear ?? items[0];
}

export async function fetchSuggestions(
  type: EntryType,
  query: string,
  signal?: AbortSignal
): Promise<SuggestionResult> {
  const trimmed = query.trim();
  if (!trimmed) {
    const active = getActiveProviders();
    return {
      suggestions: [],
      activeProvider: active[type],
      usedFallback: type !== 'book' && active[type] !== 'tmdb',
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const active = getActiveProviders();
    return {
      suggestions: [],
      activeProvider: active[type],
      usedFallback: false,
      error: 'offline',
      message: 'You are offline. You can still save this title manually.',
    };
  }

  // Books: Open Library only
  if (type === 'book') {
    try {
      const items = await searchOpenLibraryBooks(trimmed, signal);
      return {
        suggestions: items.map(toSuggestion),
        activeProvider: 'openlibrary',
        usedFallback: false,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      return {
        suggestions: [],
        activeProvider: 'openlibrary',
        usedFallback: false,
        error: 'request_failed',
        message: 'Could not reach Open Library right now. You can still save manually.',
      };
    }
  }

  const breakerOpen = isTmdbBreakerOpen();
  const tmdbKeyMissing = CONFIG.TMDB_KEY_TYPE === 'missing';
  let tmdbFailedWithAuth = false;

  // Try TMDB first if key is present and circuit breaker is closed
  if (!breakerOpen && !tmdbKeyMissing) {
    try {
      const items =
        type === 'movie'
          ? await searchTmdbMovies(trimmed, signal)
          : await searchTmdbTv(trimmed, signal);
      recordTmdbSuccess();
      return {
        suggestions: items.map(toSuggestion),
        activeProvider: 'tmdb',
        usedFallback: false,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;

      if (err instanceof ProviderNetworkError) {
        recordTmdbFailure();
      } else if (err instanceof ProviderAuthError) {
        tmdbFailedWithAuth = true;
      }
      // Fall through to backup provider below
    }
  } else if (tmdbKeyMissing) {
    tmdbFailedWithAuth = true;
  }

  // Fallback for Movies: OMDb
  if (type === 'movie') {
    if (!CONFIG.OMDB_API_KEY) {
      return {
        suggestions: [],
        activeProvider: 'tmdb',
        usedFallback: false,
        error: tmdbFailedWithAuth ? 'tmdb_key' : 'request_failed',
        message: tmdbFailedWithAuth
          ? TMDB_UNAVAILABLE_MESSAGE
          : 'TMDB is unreachable and no OMDb backup key is set. You can still save manually.',
      };
    }

    try {
      const items = await searchOmdbMovies(trimmed, signal);
      return {
        suggestions: items.map(toSuggestion),
        activeProvider: 'omdb',
        usedFallback: true,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      return {
        suggestions: [],
        activeProvider: 'omdb',
        usedFallback: true,
        error: 'request_failed',
        message:
          err instanceof ProviderAuthError
            ? 'OMDb backup key is invalid or not activated yet. You can still save manually.'
            : 'Backup movie search failed. You can still save manually.',
      };
    }
  }

  // Fallback for TV Series: TVMaze (no API key required)
  try {
    const items = await searchTvMazeShows(trimmed, signal);
    return {
      suggestions: items.map(toSuggestion),
      activeProvider: 'tvmaze',
      usedFallback: true,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return {
      suggestions: [],
      activeProvider: 'tvmaze',
      usedFallback: true,
      error: 'request_failed',
      message: 'Backup TV search failed. You can still save manually.',
    };
  }
}

/**
 * Fetches rich metadata (poster, runtime / seasons / episodes / pages, languages)
 * using the entry's owning provider, falling back to OMDb/TVMaze when TMDB fails.
 */
export async function fetchEntryDetails(
  type: EntryType,
  externalId: string,
  fallbackTitle?: string,
  signal?: AbortSignal,
  releaseYear?: string
): Promise<EntryDetails | null> {
  if (!externalId.trim()) return null;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;

  // Books: Open Library
  if (type === 'book') {
    const item = await getOpenLibraryBookDetails(externalId, fallbackTitle, signal);
    return item ? toEntryDetails(item) : null;
  }

  // OMDb movie entry
  if (type === 'movie' && parseOmdbImdbId(externalId)) {
    const item = await getOmdbMovieDetails(externalId, signal);
    return item ? toEntryDetails(item) : null;
  }

  // TVMaze TV entry
  if (type === 'tv' && parseTvMazeId(externalId)) {
    const item = await getTvMazeShowDetails(externalId, signal);
    return item ? toEntryDetails(item) : null;
  }

  // TMDB movie / TV entry (with automatic fallback if TMDB fails or breaker is open)
  if (parseTmdbNumericId(externalId)) {
    if (!isTmdbBreakerOpen() && CONFIG.TMDB_KEY_TYPE !== 'missing') {
      try {
        const item =
          type === 'movie'
            ? await getTmdbMovieDetails(externalId, signal)
            : await getTmdbTvDetails(externalId, signal);
        recordTmdbSuccess();
        if (item) return toEntryDetails(item);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        if (err instanceof ProviderNetworkError) {
          recordTmdbFailure();
        }
      }
    }

    // Attempt rescue via backup provider using title
    const searchTitle = fallbackTitle?.trim();
    if (!searchTitle) return null;

    if (type === 'movie' && CONFIG.OMDB_API_KEY) {
      try {
        const results = await searchOmdbMovies(searchTitle, signal);
        const match = pickBestTitleMatch(results, searchTitle, releaseYear);
        if (match) {
          const detail = await getOmdbMovieDetails(match.externalId, signal);
          if (detail) {
            // Preserve the entry's original TMDB externalId unless caller wants to overwrite
            return {
              ...toEntryDetails(detail),
              externalId,
              source: 'omdb',
            };
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
      }
    }

    if (type === 'tv') {
      try {
        const results = await searchTvMazeShows(searchTitle, signal);
        const match = pickBestTitleMatch(results, searchTitle, releaseYear);
        if (match) {
          const detail = await getTvMazeShowDetails(match.externalId, signal);
          if (detail) {
            return {
              ...toEntryDetails(detail),
              externalId,
              source: 'tvmaze',
            };
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
      }
    }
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
  let tmdbPosterUrl: string | undefined;
  let omdbPosterUrl: string | undefined;
  let tvmazePosterUrl: string | undefined;
  let openLibraryCoverUrl: string | undefined;

  // 1. TMDB GET /configuration
  if (CONFIG.TMDB_KEY_TYPE === 'missing') {
    results.push({
      id: 'tmdb-config',
      label: 'TMDB /configuration',
      status: 'fail',
      detail: TMDB_UNAVAILABLE_MESSAGE,
    });
  } else {
    try {
      const { url, headers } = buildTmdbRequest('/configuration');
      const res = await fetchWithTimeout(url, { headers }, CONFIG.PRIMARY_REQUEST_TIMEOUT_MS);
      if (!res.ok) {
        results.push({
          id: 'tmdb-config',
          label: 'TMDB /configuration',
          status: 'fail',
          detail:
            res.status === 401 || res.status === 403
              ? `HTTP ${res.status}: Invalid TMDB key or token.`
              : `HTTP ${res.status} from TMDB.`,
        });
      } else {
        recordTmdbSuccess();
        results.push({
          id: 'tmdb-config',
          label: 'TMDB /configuration',
          status: 'pass',
          detail: `OK (${CONFIG.TMDB_KEY_TYPE === 'v4' ? 'v4 token' : 'v3 key'}).`,
        });

        try {
          const movies = await searchTmdbMovies('dune');
          tmdbPosterUrl = movies.find((m) => Boolean(m.posterUrl))?.posterUrl;
        } catch {
          // Use fallback poster URL below
        }
      }
    } catch (err) {
      if (err instanceof ProviderNetworkError) {
        recordTmdbFailure();
      }
      results.push({
        id: 'tmdb-config',
        label: 'TMDB /configuration',
        status: 'fail',
        detail: err instanceof Error ? err.message : 'Network request failed.',
      });
    }
  }

  // 2. OMDb search (movies fallback)
  if (!CONFIG.OMDB_API_KEY) {
    results.push({
      id: 'omdb-search',
      label: 'OMDb search ("dune")',
      status: 'fail',
      detail: 'VITE_OMDB_API_KEY is missing.',
    });
  } else {
    try {
      const movies = await searchOmdbMovies('dune');
      const first = movies[0];
      omdbPosterUrl = movies.find((m) => Boolean(m.posterUrl))?.posterUrl;
      results.push({
        id: 'omdb-search',
        label: 'OMDb search ("dune")',
        status: 'pass',
        detail: first ? `Found "${first.title}".` : 'Reachable (0 results).',
      });
    } catch (err) {
      results.push({
        id: 'omdb-search',
        label: 'OMDb search ("dune")',
        status: 'fail',
        detail: err instanceof Error ? err.message : 'OMDb request failed.',
      });
    }
  }

  // 3. TVMaze search (TV fallback, no key needed)
  try {
    const shows = await searchTvMazeShows('dune');
    const first = shows[0];
    tvmazePosterUrl = shows.find((s) => Boolean(s.posterUrl))?.posterUrl;
    results.push({
      id: 'tvmaze-search',
      label: 'TVMaze search ("dune")',
      status: 'pass',
      detail: first ? `Found "${first.title}".` : 'Reachable (0 results).',
    });
  } catch (err) {
    results.push({
      id: 'tvmaze-search',
      label: 'TVMaze search ("dune")',
      status: 'fail',
      detail: err instanceof Error ? err.message : 'TVMaze request failed.',
    });
  }

  // 4. Open Library search (books)
  try {
    const books = await searchOpenLibraryBooks('dune');
    const first = books[0];
    openLibraryCoverUrl = books.find((b) => Boolean(b.posterUrl))?.posterUrl;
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

  // 5. Image checks
  const tmdbImgCheck = await testLoadImage(
    tmdbPosterUrl ?? buildTmdbPosterUrl('/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg')!
  );
  results.push({
    id: 'tmdb-image',
    label: 'TMDB poster image',
    status: tmdbImgCheck.ok ? 'pass' : 'fail',
    detail: tmdbImgCheck.detail,
  });

  if (omdbPosterUrl) {
    const omdbImgCheck = await testLoadImage(omdbPosterUrl);
    results.push({
      id: 'omdb-image',
      label: 'OMDb poster image',
      status: omdbImgCheck.ok ? 'pass' : 'fail',
      detail: omdbImgCheck.detail,
    });
  }

  if (tvmazePosterUrl) {
    const tvmazeImgCheck = await testLoadImage(tvmazePosterUrl);
    results.push({
      id: 'tvmaze-image',
      label: 'TVMaze poster image',
      status: tvmazeImgCheck.ok ? 'pass' : 'fail',
      detail: tvmazeImgCheck.detail,
    });
  }

  const olImgCheck = await testLoadImage(
    openLibraryCoverUrl ?? `${CONFIG.OPEN_LIBRARY_COVER_URL}/12818862-M.jpg?default=false`
  );
  results.push({
    id: 'openlibrary-image',
    label: 'Open Library cover image',
    status: olImgCheck.ok ? 'pass' : 'fail',
    detail: olImgCheck.detail,
  });

  return results;
}
