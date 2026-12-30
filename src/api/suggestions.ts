import { CONFIG } from '../config';
import type { EntryType, Suggestion } from '../types';

export interface SuggestionResult {
  suggestions: Suggestion[];
  error?: 'offline' | 'missing_tmdb_key' | 'request_failed';
  message?: string;
}

interface TmdbMovieItem {
  id: number;
  title?: string;
  original_title?: string;
  poster_path?: string | null;
  release_date?: string;
}

interface TmdbTvItem {
  id: number;
  name?: string;
  original_name?: string;
  poster_path?: string | null;
  first_air_date?: string;
}

interface TmdbResponse<T> {
  results?: T[];
}

interface OpenLibraryDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
}

interface OpenLibraryResponse {
  docs?: OpenLibraryDoc[];
}

function extractYear(dateStr?: string): string | undefined {
  if (!dateStr) return undefined;
  const match = /^(\d{4})/.exec(dateStr);
  return match ? match[1] : undefined;
}

export async function fetchSuggestions(
  type: EntryType,
  query: string,
  signal?: AbortSignal
): Promise<SuggestionResult> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { suggestions: [] };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      suggestions: [],
      error: 'offline',
      message: 'You are offline. You can still save this title manually.',
    };
  }

  if (type === 'book') {
    return fetchOpenLibraryBooks(trimmed, signal);
  }

  return fetchTmdbMedia(type, trimmed, signal);
}

async function fetchTmdbMedia(
  type: 'movie' | 'tv',
  query: string,
  signal?: AbortSignal
): Promise<SuggestionResult> {
  if (!CONFIG.TMDB_API_KEY) {
    return {
      suggestions: [],
      error: 'missing_tmdb_key',
      message: 'Add VITE_TMDB_API_KEY to search TMDB. You can still save manually.',
    };
  }

  const endpoint = type === 'movie' ? '/search/movie' : '/search/tv';
  const url = new URL(`${CONFIG.TMDB_BASE_URL}${endpoint}`);
  url.searchParams.set('api_key', CONFIG.TMDB_API_KEY);
  url.searchParams.set('query', query);
  url.searchParams.set('include_adult', 'false');
  url.searchParams.set('language', 'en-US');
  url.searchParams.set('page', '1');

  try {
    const response = await fetch(url.toString(), { signal });
    if (!response.ok) {
      return {
        suggestions: [],
        error: 'request_failed',
        message: 'Could not reach TMDB right now. You can still save manually.',
      };
    }

    if (type === 'movie') {
      const data = (await response.json()) as TmdbResponse<TmdbMovieItem>;
      const suggestions: Suggestion[] = (data.results ?? [])
        .slice(0, CONFIG.MAX_SUGGESTIONS)
        .map((item) => ({
          externalId: `tmdb-movie-${item.id}`,
          source: 'tmdb',
          title: item.title || item.original_title || 'Untitled',
          posterUrl: item.poster_path
            ? `${CONFIG.TMDB_IMAGE_BASE_URL}${item.poster_path}`
            : undefined,
          releaseYear: extractYear(item.release_date),
        }));
      return { suggestions };
    }

    const data = (await response.json()) as TmdbResponse<TmdbTvItem>;
    const suggestions: Suggestion[] = (data.results ?? [])
      .slice(0, CONFIG.MAX_SUGGESTIONS)
      .map((item) => ({
        externalId: `tmdb-tv-${item.id}`,
        source: 'tmdb',
        title: item.name || item.original_name || 'Untitled',
        posterUrl: item.poster_path
          ? `${CONFIG.TMDB_IMAGE_BASE_URL}${item.poster_path}`
          : undefined,
        releaseYear: extractYear(item.first_air_date),
      }));
    return { suggestions };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    return {
      suggestions: [],
      error: isOffline ? 'offline' : 'request_failed',
      message: isOffline
        ? 'You are offline. You can still save this title manually.'
        : 'Search failed. You can still save this title manually.',
    };
  }
}

async function fetchOpenLibraryBooks(
  query: string,
  signal?: AbortSignal
): Promise<SuggestionResult> {
  const url = new URL(CONFIG.OPEN_LIBRARY_SEARCH_URL);
  url.searchParams.set('q', query);
  url.searchParams.set('limit', String(CONFIG.MAX_SUGGESTIONS));
  url.searchParams.set('fields', 'key,title,author_name,first_publish_year,cover_i');

  try {
    const response = await fetch(url.toString(), { signal });
    if (!response.ok) {
      return {
        suggestions: [],
        error: 'request_failed',
        message: 'Could not reach Open Library right now. You can still save manually.',
      };
    }

    const data = (await response.json()) as OpenLibraryResponse;
    const suggestions: Suggestion[] = (data.docs ?? [])
      .slice(0, CONFIG.MAX_SUGGESTIONS)
      .filter((doc) => Boolean(doc.title))
      .map((doc, idx) => ({
        externalId: doc.key ? `ol-${doc.key.replace(/^\/works\//, '')}` : `ol-${idx}-${query}`,
        source: 'openlibrary',
        title: doc.title ?? 'Untitled',
        posterUrl: doc.cover_i
          ? `${CONFIG.OPEN_LIBRARY_COVER_URL}/${doc.cover_i}-M.jpg`
          : undefined,
        releaseYear: doc.first_publish_year ? String(doc.first_publish_year) : undefined,
        creator: doc.author_name && doc.author_name.length > 0 ? doc.author_name[0] : undefined,
      }));

    return { suggestions };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    return {
      suggestions: [],
      error: isOffline ? 'offline' : 'request_failed',
      message: isOffline
        ? 'You are offline. You can still save this title manually.'
        : 'Book search failed. You can still save this title manually.',
    };
  }
}
