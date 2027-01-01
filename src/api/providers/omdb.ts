import { CONFIG } from '../../config';
import { getCachedOmdbDetails, setCachedOmdbDetails } from '../../db';
import type { EntryDetails, EntryType } from '../../types';
import { dedupeLanguages, formatYearDisplay, normalizePosterUrl } from '../../utils/format';
import { normalizeTitle } from '../../utils/match';
import {
  OMDB_KEY_BANNER_MESSAGE,
  OMDB_LIMIT_BANNER_MESSAGE,
  setOmdbStatus,
} from '../omdbStatus';
import {
  extractYear,
  fetchWithTimeout,
  ProviderAuthError,
  ProviderLimitError,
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
  Writer?: string;
  Actors?: string;
  Genre?: string;
  Plot?: string;
  imdbRating?: string;
  imdbVotes?: string;
  totalSeasons?: string;
  Type?: string;
}

function cleanOmdbValue(value?: string): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.toUpperCase() === 'N/A') return undefined;
  return trimmed;
}

function parseOmdbList(value?: string): string[] | undefined {
  const cleaned = cleanOmdbValue(value);
  if (!cleaned) return undefined;
  const items = cleaned
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && part.toUpperCase() !== 'N/A');
  return items.length > 0 ? Array.from(new Set(items)) : undefined;
}

function parseOmdbRuntimeMinutes(runtime?: string): number | undefined {
  const cleaned = cleanOmdbValue(runtime);
  if (!cleaned) return undefined;
  const match = /(\d+)/.exec(cleaned);
  if (!match) return undefined;
  const num = Number(match[1]);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : undefined;
}

function parseOmdbTotalSeasons(value?: string): number | undefined {
  const cleaned = cleanOmdbValue(value);
  if (!cleaned) return undefined;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : undefined;
}

function parseOmdbLanguages(language?: string): string[] {
  const parts = parseOmdbList(language);
  return parts ? dedupeLanguages(parts) : [];
}

/**
 * Extracts an optional trailing 4-digit year hint from a search query.
 * Example: "Dune 2021" -> { query: "Dune", year: "2021" }
 */
export function parseQueryAndYearHint(rawInput: string): { query: string; year?: string } {
  const trimmed = rawInput.trim();
  const match = /^(.+?)\s+((?:19|20)\d{2})$/.exec(trimmed);
  if (match && match[1].trim().length >= CONFIG.OMDB_MIN_QUERY_LENGTH) {
    return { query: match[1].trim(), year: match[2] };
  }
  return { query: trimmed };
}

function throwIfOmdbErrorMessage(errorText?: string): 'empty' | 'ok' {
  const msg = (errorText ?? '').toLowerCase();
  if (msg.includes('request limit') || msg.includes('limit reached')) {
    setOmdbStatus('limit');
    throw new ProviderLimitError(OMDB_LIMIT_BANNER_MESSAGE);
  }
  if (msg.includes('invalid api key') || msg.includes('no api key')) {
    setOmdbStatus('invalid_key');
    throw new ProviderAuthError(OMDB_KEY_BANNER_MESSAGE);
  }
  if (msg.includes('not found') || msg.includes('too many results')) {
    setOmdbStatus('ok');
    return 'empty';
  }
  throw new Error(errorText || 'OMDb request failed.');
}

function mapOmdbDetailToItem(
  data: OmdbDetailResponse,
  fallbackImdbId?: string
): NormalizedMediaItem {
  const imdbId = cleanOmdbValue(data.imdbID) ?? fallbackImdbId ?? '';
  const isSeries = (data.Type ?? '').toLowerCase() === 'series';
  const rawYear = cleanOmdbValue(data.Year);
  const releaseYear = isSeries ? formatYearDisplay(rawYear) : extractYear(rawYear);
  const director = cleanOmdbValue(data.Director);
  const writers = parseOmdbList(data.Writer);
  const actors = parseOmdbList(data.Actors);
  const genres = parseOmdbList(data.Genre);

  return {
    title: cleanOmdbValue(data.Title) ?? 'Untitled',
    releaseYear,
    posterUrl: normalizePosterUrl(cleanOmdbValue(data.Poster)),
    creator: director ?? writers?.[0],
    runtimeMinutes: parseOmdbRuntimeMinutes(data.Runtime),
    totalSeasons: parseOmdbTotalSeasons(data.totalSeasons),
    languages: parseOmdbLanguages(data.Language),
    source: 'omdb',
    externalId: imdbId,
    imdbId: imdbId || undefined,
    plot: cleanOmdbValue(data.Plot),
    director,
    writers,
    actors,
    genres,
    imdbRating: cleanOmdbValue(data.imdbRating),
    imdbVotes: cleanOmdbValue(data.imdbVotes),
  };
}

function itemToDetails(item: NormalizedMediaItem): EntryDetails {
  return {
    title: item.title,
    metaTitle: item.title,
    posterUrl: item.posterUrl,
    releaseYear: item.releaseYear,
    creator: item.creator,
    runtimeMinutes: item.runtimeMinutes,
    totalSeasons: item.totalSeasons,
    languages: item.languages.length > 0 ? item.languages : undefined,
    source: 'omdb',
    externalId: item.imdbId ?? item.externalId,
    imdbId: item.imdbId,
    plot: item.plot,
    director: item.director,
    writers: item.writers,
    actors: item.actors,
    genres: item.genres,
    imdbRating: item.imdbRating,
    imdbVotes: item.imdbVotes,
  };
}

export function parseOmdbImdbId(externalId?: string): string | null {
  if (!externalId) return null;
  const trimmed = externalId.trim();
  if (!trimmed) return null;
  if (/^tt\d+$/i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('omdb-')) {
    const id = trimmed.slice('omdb-'.length).trim();
    return /^tt\d+$/i.test(id) ? id : null;
  }
  return null;
}

export async function searchOmdb(
  rawQuery: string,
  type: 'movie' | 'tv',
  signal?: AbortSignal,
  explicitYear?: string
): Promise<NormalizedMediaItem[]> {
  if (!CONFIG.OMDB_API_KEY) {
    setOmdbStatus('invalid_key');
    throw new ProviderAuthError(OMDB_KEY_BANNER_MESSAGE);
  }

  const parsed = parseQueryAndYearHint(rawQuery);
  const query = parsed.query;
  const year = explicitYear ? extractYear(explicitYear) : parsed.year;

  const url = new URL(CONFIG.OMDB_BASE_URL);
  url.searchParams.set('apikey', CONFIG.OMDB_API_KEY);
  url.searchParams.set('s', query);
  url.searchParams.set('type', type === 'tv' ? 'series' : 'movie');
  url.searchParams.set('page', '1');
  if (year) {
    url.searchParams.set('y', year);
  }

  const response = await fetchWithTimeout(
    url.toString(),
    { signal, headers: { Accept: 'application/json' } },
    CONFIG.REQUEST_TIMEOUT_MS
  );

  if (response.status === 401 || response.status === 403) {
    setOmdbStatus('invalid_key');
    throw new ProviderAuthError(OMDB_KEY_BANNER_MESSAGE);
  }
  if (!response.ok) {
    throw new Error(`OMDb HTTP ${response.status}`);
  }

  const data = (await response.json()) as OmdbSearchResponse;
  if (data.Response === 'False') {
    const outcome = throwIfOmdbErrorMessage(data.Error);
    if (outcome === 'empty') return [];
  }
  setOmdbStatus('ok');

  return (data.Search ?? []).slice(0, CONFIG.MAX_SUGGESTIONS).map((item) => {
    const rawYear = cleanOmdbValue(item.Year);
    const imdbId = cleanOmdbValue(item.imdbID) ?? '';
    return {
      title: cleanOmdbValue(item.Title) ?? 'Untitled',
      releaseYear: type === 'tv' ? formatYearDisplay(rawYear) : extractYear(rawYear),
      posterUrl: normalizePosterUrl(cleanOmdbValue(item.Poster)),
      languages: [],
      source: 'omdb',
      externalId: imdbId,
      imdbId: imdbId || undefined,
    };
  });
}

/**
 * Fetches full OMDb details by imdbID with plot=full.
 * Checks IndexedDB cache first so the same title is never fetched twice.
 */
export async function getOmdbDetailsByImdbId(
  imdbIdOrExternalId: string,
  signal?: AbortSignal,
  options: { bypassCache?: boolean } = {}
): Promise<EntryDetails | null> {
  const imdbId = parseOmdbImdbId(imdbIdOrExternalId);
  if (!imdbId) return null;

  if (!options.bypassCache) {
    const cached = await getCachedOmdbDetails(imdbId);
    if (cached) return cached;
  }

  if (!CONFIG.OMDB_API_KEY) {
    setOmdbStatus('invalid_key');
    return null;
  }

  const url = new URL(CONFIG.OMDB_BASE_URL);
  url.searchParams.set('apikey', CONFIG.OMDB_API_KEY);
  url.searchParams.set('i', imdbId);
  url.searchParams.set('plot', 'full');

  const response = await fetchWithTimeout(
    url.toString(),
    { signal, headers: { Accept: 'application/json' } },
    CONFIG.REQUEST_TIMEOUT_MS
  );

  if (response.status === 401 || response.status === 403) {
    setOmdbStatus('invalid_key');
    throw new ProviderAuthError(OMDB_KEY_BANNER_MESSAGE);
  }
  if (!response.ok) return null;

  const data = (await response.json()) as OmdbDetailResponse;
  if (data.Response === 'False') {
    const outcome = throwIfOmdbErrorMessage(data.Error);
    if (outcome === 'empty') return null;
  }
  setOmdbStatus('ok');

  const details = itemToDetails(mapOmdbDetailToItem(data, imdbId));
  await setCachedOmdbDetails(imdbId, details);
  return details;
}

function isStrictOmdbMatch(
  candidateTitle: string | undefined,
  candidateYearRaw: string | undefined,
  expectedTitle: string,
  expectedYear: string | undefined,
  type: Extract<EntryType, 'movie' | 'tv'>
): boolean {
  const normExpected = normalizeTitle(expectedTitle);
  const normCandidate = normalizeTitle(candidateTitle ?? '');
  if (!normExpected || !normCandidate || normExpected !== normCandidate) {
    return false;
  }

  if (expectedYear) {
    const candidateYearStr = extractYear(candidateYearRaw);
    if (!candidateYearStr) return false;
    const expectedNum = Number(expectedYear);
    const candidateNum = Number(candidateYearStr);
    if (!Number.isFinite(expectedNum) || !Number.isFinite(candidateNum)) return false;

    if (type === 'tv') {
      return Math.abs(candidateNum - expectedNum) <= 1;
    }
    return candidateNum === expectedNum;
  }

  return true;
}

/**
 * Strictly looks up a movie or TV series on OMDb by title + optional release year.
 * Accepts a result ONLY when normalizedTitle matches AND year matches (for TV series,
 * start year within 1 year). Returns null instead of guessing when ambiguous or unverified.
 */
export async function lookupOmdbByTitle(
  type: Extract<EntryType, 'movie' | 'tv'>,
  title: string,
  releaseYear?: string,
  signal?: AbortSignal
): Promise<EntryDetails | null> {
  if (!CONFIG.OMDB_API_KEY) return null;
  const cleanTitle = title.trim();
  if (!cleanTitle) return null;

  const yearOnly = extractYear(releaseYear);
  const omdbType = type === 'tv' ? 'series' : 'movie';

  const tryDirect = async (withYear: boolean): Promise<EntryDetails | null> => {
    const url = new URL(CONFIG.OMDB_BASE_URL);
    url.searchParams.set('apikey', CONFIG.OMDB_API_KEY);
    url.searchParams.set('t', cleanTitle);
    url.searchParams.set('type', omdbType);
    url.searchParams.set('plot', 'full');
    if (withYear && yearOnly) {
      url.searchParams.set('y', yearOnly);
    }

    const res = await fetchWithTimeout(
      url.toString(),
      { signal, headers: { Accept: 'application/json' } },
      CONFIG.REQUEST_TIMEOUT_MS
    );
    if (res.status === 401 || res.status === 403) {
      setOmdbStatus('invalid_key');
      throw new ProviderAuthError(OMDB_KEY_BANNER_MESSAGE);
    }
    if (!res.ok) return null;

    const data = (await res.json()) as OmdbDetailResponse;
    if (data.Response === 'False') {
      const outcome = throwIfOmdbErrorMessage(data.Error);
      if (outcome === 'empty') return null;
    }
    setOmdbStatus('ok');

    const mapped = mapOmdbDetailToItem(data);
    if (!isStrictOmdbMatch(mapped.title, mapped.releaseYear, cleanTitle, yearOnly, type)) {
      return null;
    }

    const details = itemToDetails(mapped);
    if (details.imdbId) {
      await setCachedOmdbDetails(details.imdbId, details);
    }
    return details;
  };

  if (yearOnly) {
    const exact = await tryDirect(true);
    if (exact) return exact;
  } else {
    const direct = await tryDirect(false);
    if (direct) return direct;
  }

  // Fallback to search endpoint with strict title + year check (never take results[0] blindly)
  const results = await searchOmdb(cleanTitle, type, signal, yearOnly);
  if (results.length === 0) return null;

  const matching = results.filter((item) =>
    isStrictOmdbMatch(item.title, item.releaseYear, cleanTitle, yearOnly, type)
  );
  if (matching.length === 0) return null;

  // If no year hint was given and multiple distinct imdbIds share the exact title, reject as ambiguous
  const distinctIds = new Set(matching.map((item) => item.imdbId).filter(Boolean));
  if (!yearOnly && distinctIds.size > 1) {
    return null;
  }

  const chosen = matching[0];
  if (!chosen?.imdbId) return null;
  return getOmdbDetailsByImdbId(chosen.imdbId, signal);
}
