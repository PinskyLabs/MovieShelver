import { CONFIG } from '../../config';
import { dedupeLanguages, resolveLanguageName } from '../../utils/format';
import {
  extractYear,
  fetchWithTimeout,
  ProviderAuthError,
  type NormalizedMediaItem,
} from './types';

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

interface TmdbSpokenLanguage {
  iso_639_1?: string;
  english_name?: string;
  name?: string;
}

interface TmdbSeasonSummary {
  season_number?: number;
  episode_count?: number;
}

interface TmdbMovieDetail {
  id: number;
  title?: string;
  original_title?: string;
  poster_path?: string | null;
  release_date?: string;
  runtime?: number | null;
  original_language?: string;
  spoken_languages?: TmdbSpokenLanguage[];
}

interface TmdbTvDetail {
  id: number;
  name?: string;
  original_name?: string;
  poster_path?: string | null;
  first_air_date?: string;
  number_of_seasons?: number;
  number_of_episodes?: number;
  seasons?: TmdbSeasonSummary[];
  original_language?: string;
  spoken_languages?: TmdbSpokenLanguage[];
}

interface TmdbResponse<T> {
  results?: T[];
}

export function buildTmdbRequest(
  path: string,
  params: Record<string, string> = {}
): { url: string; headers: HeadersInit } {
  const url = new URL(`${CONFIG.TMDB_BASE_URL}${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (CONFIG.TMDB_KEY_TYPE === 'v4') {
    headers.Authorization = `Bearer ${CONFIG.TMDB_API_KEY}`;
  } else if (CONFIG.TMDB_KEY_TYPE === 'v3') {
    url.searchParams.set('api_key', CONFIG.TMDB_API_KEY);
  }

  return { url: url.toString(), headers };
}

export function buildTmdbPosterUrl(posterPath?: string | null): string | undefined {
  if (!posterPath) return undefined;
  const clean = posterPath.startsWith('/') ? posterPath : `/${posterPath}`;
  return `${CONFIG.TMDB_IMAGE_BASE_URL}${clean}`;
}

export function parseTmdbNumericId(externalId: string): string | null {
  const trimmed = externalId.trim();
  if (!trimmed) return null;
  const prefixed = /^tmdb-(?:movie|tv)-(\d+)$/.exec(trimmed);
  if (prefixed) return prefixed[1];
  if (/^\d+$/.test(trimmed)) return trimmed;
  return null;
}

function extractTmdbLanguages(
  originalCode?: string,
  spokenLanguages?: TmdbSpokenLanguage[]
): string[] {
  const spoken = spokenLanguages ?? [];
  const ordered: string[] = [];

  if (originalCode) {
    const matched = spoken.find(
      (lang) => lang.iso_639_1?.toLowerCase() === originalCode.toLowerCase()
    );
    if (matched?.english_name) ordered.push(matched.english_name);
    else if (matched?.name) ordered.push(matched.name);
    else ordered.push(resolveLanguageName(originalCode));
  }

  for (const lang of spoken) {
    if (lang.english_name) ordered.push(lang.english_name);
    else if (lang.name) ordered.push(lang.name);
    else if (lang.iso_639_1) ordered.push(resolveLanguageName(lang.iso_639_1));
  }

  return dedupeLanguages(ordered);
}

function countRegularSeasons(detail: TmdbTvDetail): number | undefined {
  if (Array.isArray(detail.seasons) && detail.seasons.length > 0) {
    const regular = detail.seasons.filter(
      (season) => typeof season.season_number === 'number' && season.season_number > 0
    );
    if (regular.length > 0) return regular.length;
  }
  if (typeof detail.number_of_seasons === 'number' && detail.number_of_seasons > 0) {
    return detail.number_of_seasons;
  }
  return undefined;
}

export async function searchTmdbMovies(
  query: string,
  signal?: AbortSignal
): Promise<NormalizedMediaItem[]> {
  if (CONFIG.TMDB_KEY_TYPE === 'missing') {
    throw new ProviderAuthError('TMDB key missing or invalid.');
  }

  const { url, headers } = buildTmdbRequest('/search/movie', {
    query,
    include_adult: 'false',
    language: 'en-US',
    page: '1',
  });

  const response = await fetchWithTimeout(
    url,
    { signal, headers },
    CONFIG.PRIMARY_REQUEST_TIMEOUT_MS
  );
  if (response.status === 401 || response.status === 403) {
    throw new ProviderAuthError(`HTTP ${response.status}: Invalid TMDB credential.`);
  }
  if (!response.ok) {
    throw new Error(`TMDB HTTP ${response.status}`);
  }

  const data = (await response.json()) as TmdbResponse<TmdbMovieItem>;
  return (data.results ?? []).slice(0, CONFIG.MAX_SUGGESTIONS).map((item) => ({
    title: item.title || item.original_title || 'Untitled',
    releaseYear: extractYear(item.release_date),
    posterUrl: buildTmdbPosterUrl(item.poster_path),
    languages: [],
    source: 'tmdb',
    externalId: `tmdb-movie-${item.id}`,
  }));
}

export async function searchTmdbTv(
  query: string,
  signal?: AbortSignal
): Promise<NormalizedMediaItem[]> {
  if (CONFIG.TMDB_KEY_TYPE === 'missing') {
    throw new ProviderAuthError('TMDB key missing or invalid.');
  }

  const { url, headers } = buildTmdbRequest('/search/tv', {
    query,
    include_adult: 'false',
    language: 'en-US',
    page: '1',
  });

  const response = await fetchWithTimeout(
    url,
    { signal, headers },
    CONFIG.PRIMARY_REQUEST_TIMEOUT_MS
  );
  if (response.status === 401 || response.status === 403) {
    throw new ProviderAuthError(`HTTP ${response.status}: Invalid TMDB credential.`);
  }
  if (!response.ok) {
    throw new Error(`TMDB HTTP ${response.status}`);
  }

  const data = (await response.json()) as TmdbResponse<TmdbTvItem>;
  return (data.results ?? []).slice(0, CONFIG.MAX_SUGGESTIONS).map((item) => ({
    title: item.name || item.original_name || 'Untitled',
    releaseYear: extractYear(item.first_air_date),
    posterUrl: buildTmdbPosterUrl(item.poster_path),
    languages: [],
    source: 'tmdb',
    externalId: `tmdb-tv-${item.id}`,
  }));
}

export async function getTmdbMovieDetails(
  externalId: string,
  signal?: AbortSignal
): Promise<NormalizedMediaItem | null> {
  const tmdbId = parseTmdbNumericId(externalId);
  if (!tmdbId || CONFIG.TMDB_KEY_TYPE === 'missing') return null;

  const { url, headers } = buildTmdbRequest(`/movie/${tmdbId}`, { language: 'en-US' });
  const response = await fetchWithTimeout(
    url,
    { signal, headers },
    CONFIG.PRIMARY_REQUEST_TIMEOUT_MS
  );
  if (response.status === 401 || response.status === 403) {
    throw new ProviderAuthError(`HTTP ${response.status}: Invalid TMDB credential.`);
  }
  if (!response.ok) return null;

  const data = (await response.json()) as TmdbMovieDetail;
  return {
    title: data.title || data.original_title || 'Untitled',
    releaseYear: extractYear(data.release_date),
    posterUrl: buildTmdbPosterUrl(data.poster_path),
    runtimeMinutes:
      typeof data.runtime === 'number' && data.runtime > 0 ? Math.round(data.runtime) : undefined,
    languages: extractTmdbLanguages(data.original_language, data.spoken_languages),
    source: 'tmdb',
    externalId: `tmdb-movie-${data.id}`,
  };
}

export async function getTmdbTvDetails(
  externalId: string,
  signal?: AbortSignal
): Promise<NormalizedMediaItem | null> {
  const tmdbId = parseTmdbNumericId(externalId);
  if (!tmdbId || CONFIG.TMDB_KEY_TYPE === 'missing') return null;

  const { url, headers } = buildTmdbRequest(`/tv/${tmdbId}`, { language: 'en-US' });
  const response = await fetchWithTimeout(
    url,
    { signal, headers },
    CONFIG.PRIMARY_REQUEST_TIMEOUT_MS
  );
  if (response.status === 401 || response.status === 403) {
    throw new ProviderAuthError(`HTTP ${response.status}: Invalid TMDB credential.`);
  }
  if (!response.ok) return null;

  const data = (await response.json()) as TmdbTvDetail;
  return {
    title: data.name || data.original_name || 'Untitled',
    releaseYear: extractYear(data.first_air_date),
    posterUrl: buildTmdbPosterUrl(data.poster_path),
    totalSeasons: countRegularSeasons(data),
    totalEpisodes:
      typeof data.number_of_episodes === 'number' && data.number_of_episodes > 0
        ? data.number_of_episodes
        : undefined,
    languages: extractTmdbLanguages(data.original_language, data.spoken_languages),
    source: 'tmdb',
    externalId: `tmdb-tv-${data.id}`,
  };
}
