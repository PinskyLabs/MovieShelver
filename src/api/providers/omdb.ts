import { CONFIG } from '../../config';
import { dedupeLanguages, normalizePosterUrl } from '../../utils/format';
import {
  extractYear,
  fetchWithTimeout,
  ProviderAuthError,
  type NormalizedMediaItem,
} from './types';

interface OmdbSearchItem {
  imdbID: string;
  Title?: string;
  Year?: string;
  Poster?: string;
  Type?: string;
}

interface OmdbSearchResponse {
  Response?: 'True' | 'False';
  Error?: string;
  Search?: OmdbSearchItem[];
}

interface OmdbDetailResponse {
  Response?: 'True' | 'False';
  Error?: string;
  imdbID?: string;
  Title?: string;
  Year?: string;
  Poster?: string;
  Runtime?: string;
  Language?: string;
  Director?: string;
}

function cleanOmdbValue(value?: string): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.toUpperCase() === 'N/A') return undefined;
  return trimmed;
}

function parseOmdbRuntimeMinutes(runtime?: string): number | undefined {
  const cleaned = cleanOmdbValue(runtime);
  if (!cleaned) return undefined;
  const match = /(\d+)/.exec(cleaned);
  if (!match) return undefined;
  const num = Number(match[1]);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : undefined;
}

function parseOmdbLanguages(language?: string): string[] {
  const cleaned = cleanOmdbValue(language);
  if (!cleaned) return [];
  const parts = cleaned
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return dedupeLanguages(parts);
}

export function parseOmdbImdbId(externalId: string): string | null {
  const trimmed = externalId.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('omdb-')) {
    const id = trimmed.slice('omdb-'.length);
    return /^tt\d+$/i.test(id) ? id : id || null;
  }
  if (/^tt\d+$/i.test(trimmed)) return trimmed;
  return null;
}

export async function searchOmdbMovies(
  query: string,
  signal?: AbortSignal
): Promise<NormalizedMediaItem[]> {
  if (!CONFIG.OMDB_API_KEY) {
    throw new ProviderAuthError('OMDb API key missing.');
  }

  const url = new URL(CONFIG.OMDB_BASE_URL);
  url.searchParams.set('apikey', CONFIG.OMDB_API_KEY);
  url.searchParams.set('s', query);
  url.searchParams.set('type', 'movie');

  const response = await fetchWithTimeout(
    url.toString(),
    { signal, headers: { Accept: 'application/json' } },
    8000
  );

  if (response.status === 401 || response.status === 403) {
    throw new ProviderAuthError('OMDb API key invalid or not yet activated.');
  }
  if (!response.ok) {
    throw new Error(`OMDb HTTP ${response.status}`);
  }

  const data = (await response.json()) as OmdbSearchResponse;
  if (data.Response === 'False') {
    const msg = (data.Error ?? '').toLowerCase();
    if (msg.includes('invalid api key') || msg.includes('no api key')) {
      throw new ProviderAuthError(data.Error || 'Invalid OMDb API key.');
    }
    if (msg.includes('not found') || msg.includes('too many results')) {
      return [];
    }
    throw new Error(data.Error || 'OMDb search failed.');
  }

  return (data.Search ?? []).slice(0, CONFIG.MAX_SUGGESTIONS).map((item) => ({
    title: cleanOmdbValue(item.Title) ?? 'Untitled',
    releaseYear: extractYear(cleanOmdbValue(item.Year)),
    posterUrl: normalizePosterUrl(cleanOmdbValue(item.Poster)),
    languages: [],
    source: 'omdb',
    externalId: `omdb-${item.imdbID}`,
  }));
}

export async function getOmdbMovieDetails(
  externalId: string,
  signal?: AbortSignal
): Promise<NormalizedMediaItem | null> {
  if (!CONFIG.OMDB_API_KEY) return null;
  const imdbId = parseOmdbImdbId(externalId);
  if (!imdbId) return null;

  const url = new URL(CONFIG.OMDB_BASE_URL);
  url.searchParams.set('apikey', CONFIG.OMDB_API_KEY);
  url.searchParams.set('i', imdbId);

  const response = await fetchWithTimeout(
    url.toString(),
    { signal, headers: { Accept: 'application/json' } },
    8000
  );

  if (response.status === 401 || response.status === 403) {
    throw new ProviderAuthError('OMDb API key invalid or not yet activated.');
  }
  if (!response.ok) return null;

  const data = (await response.json()) as OmdbDetailResponse;
  if (data.Response === 'False') return null;

  return {
    title: cleanOmdbValue(data.Title) ?? 'Untitled',
    releaseYear: extractYear(cleanOmdbValue(data.Year)),
    posterUrl: normalizePosterUrl(cleanOmdbValue(data.Poster)),
    creator: cleanOmdbValue(data.Director),
    runtimeMinutes: parseOmdbRuntimeMinutes(data.Runtime),
    languages: parseOmdbLanguages(data.Language),
    source: 'omdb',
    externalId: `omdb-${data.imdbID ?? imdbId}`,
  };
}
