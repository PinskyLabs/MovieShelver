import { CONFIG } from '../../config';
import { dedupeLanguages, normalizePosterUrl } from '../../utils/format';
import { extractYear, fetchWithTimeout, type NormalizedMediaItem } from './types';

interface TvMazeShow {
  id: number;
  name?: string;
  language?: string | null;
  runtime?: number | null;
  averageRuntime?: number | null;
  premiered?: string | null;
  image?: {
    medium?: string | null;
    original?: string | null;
  } | null;
}

interface TvMazeSearchEntry {
  show?: TvMazeShow;
}

interface TvMazeSeason {
  id: number;
  number?: number | null;
  name?: string | null;
  episodeOrder?: number | null;
}

export function parseTvMazeId(externalId: string): string | null {
  const trimmed = externalId.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('tvmaze-')) {
    const id = trimmed.slice('tvmaze-'.length);
    return /^\d+$/.test(id) ? id : null;
  }
  return null;
}

function getTvMazePosterUrl(show?: TvMazeShow): string | undefined {
  const raw = show?.image?.medium ?? show?.image?.original;
  return normalizePosterUrl(raw ?? undefined);
}

function getTvMazeRuntime(show?: TvMazeShow): number | undefined {
  const raw = show?.runtime ?? show?.averageRuntime;
  return typeof raw === 'number' && raw > 0 ? Math.round(raw) : undefined;
}

function countRegularTvMazeSeasons(seasons: TvMazeSeason[]): {
  totalSeasons?: number;
  totalEpisodes?: number;
} {
  const regular = seasons.filter((season) => {
    if (typeof season.number !== 'number' || season.number <= 0) return false;
    const name = (season.name ?? '').trim().toLowerCase();
    if (name === 'specials') return false;
    return true;
  });

  if (regular.length === 0) return {};

  const totalEpisodes = regular.reduce((sum, season) => {
    return typeof season.episodeOrder === 'number' && season.episodeOrder > 0
      ? sum + season.episodeOrder
      : sum;
  }, 0);

  return {
    totalSeasons: regular.length,
    totalEpisodes: totalEpisodes > 0 ? totalEpisodes : undefined,
  };
}

export async function searchTvMazeShows(
  query: string,
  signal?: AbortSignal
): Promise<NormalizedMediaItem[]> {
  const url = new URL(`${CONFIG.TVMAZE_BASE_URL}/search/shows`);
  url.searchParams.set('q', query);

  const response = await fetchWithTimeout(
    url.toString(),
    { signal, headers: { Accept: 'application/json' } },
    8000
  );
  if (!response.ok) {
    throw new Error(`TVMaze HTTP ${response.status}`);
  }

  const data = (await response.json()) as TvMazeSearchEntry[];
  return data
    .map((entry) => entry.show)
    .filter((show): show is TvMazeShow => Boolean(show && show.id && show.name))
    .slice(0, CONFIG.MAX_SUGGESTIONS)
    .map((show) => ({
      title: show.name ?? 'Untitled',
      releaseYear: extractYear(show.premiered ?? undefined),
      posterUrl: getTvMazePosterUrl(show),
      runtimeMinutes: getTvMazeRuntime(show),
      languages: show.language ? dedupeLanguages([show.language]) : [],
      source: 'tvmaze',
      externalId: `tvmaze-${show.id}`,
    }));
}

export async function getTvMazeShowDetails(
  externalId: string,
  signal?: AbortSignal
): Promise<NormalizedMediaItem | null> {
  const showId = parseTvMazeId(externalId);
  if (!showId) return null;

  const [showRes, seasonsRes] = await Promise.all([
    fetchWithTimeout(
      `${CONFIG.TVMAZE_BASE_URL}/shows/${showId}`,
      { signal, headers: { Accept: 'application/json' } },
      8000
    ),
    fetchWithTimeout(
      `${CONFIG.TVMAZE_BASE_URL}/shows/${showId}/seasons`,
      { signal, headers: { Accept: 'application/json' } },
      8000
    ).catch(() => null),
  ]);

  if (!showRes.ok) return null;
  const show = (await showRes.json()) as TvMazeShow;

  let seasonStats: { totalSeasons?: number; totalEpisodes?: number } = {};
  if (seasonsRes && seasonsRes.ok) {
    const seasons = (await seasonsRes.json()) as TvMazeSeason[];
    if (Array.isArray(seasons)) {
      seasonStats = countRegularTvMazeSeasons(seasons);
    }
  }

  return {
    title: show.name ?? 'Untitled',
    releaseYear: extractYear(show.premiered ?? undefined),
    posterUrl: getTvMazePosterUrl(show),
    runtimeMinutes: getTvMazeRuntime(show),
    totalSeasons: seasonStats.totalSeasons,
    totalEpisodes: seasonStats.totalEpisodes,
    languages: show.language ? dedupeLanguages([show.language]) : [],
    source: 'tvmaze',
    externalId: `tvmaze-${show.id}`,
  };
}
