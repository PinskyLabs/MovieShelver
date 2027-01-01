import { findMatchingEntriesInDb } from '../db';
import type { Entry, EntryType, WishlistItem } from '../types';
import { getEntryYear } from './date';

export interface MatchableTitle {
  type: EntryType;
  title: string;
  titleKey?: string;
  releaseYear?: string;
  imdbId?: string;
  olWorkKey?: string;
}

/**
 * Normalizes a title for fuzzy equality and IndexedDB lookup:
 * - lowercase
 * - strip accents (NFD)
 * - turn "&" into "and"
 * - remove punctuation
 * - collapse spaces
 * - drop a leading "the", "a", or "an"
 */
export function normalizeTitle(value: string): string {
  if (!value) return '';
  const cleaned = value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned.replace(/^(the|a|an)\s+/, '');
}

/**
 * Matches a title against a user search query using normalizeTitle:
 * splits the query into words and returns true when every word appears
 * somewhere inside the normalized title.
 */
export function matchesTitleQuery(title: string, query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;

  const normQuery = normalizeTitle(trimmed);
  const normTitle = normalizeTitle(title);

  if (normQuery) {
    const words = normQuery.split(' ').filter(Boolean);
    return words.every((word) => normTitle.includes(word));
  }

  // Fallback when query only consisted of leading article/punctuation (e.g. "the")
  const fallbackWords = trimmed
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (fallbackWords.length === 0) return true;
  const rawTitle = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return fallbackWords.every((word) => rawTitle.includes(word));
}

export function normalizeImdbId(value?: string): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim().toLowerCase();
  if (/^tt\d+$/.test(trimmed)) return trimmed;
  if (trimmed.startsWith('omdb-')) {
    const stripped = trimmed.slice('omdb-'.length).trim();
    if (/^tt\d+$/.test(stripped)) return stripped;
  }
  return undefined;
}

export function normalizeOlWorkKey(value?: string): string | undefined {
  if (!value) return undefined;
  let trimmed = value.trim();
  if (trimmed.startsWith('ol-')) {
    trimmed = trimmed.slice(3);
  }
  trimmed = trimmed.replace(/^\/?works\//i, '').trim();
  return /^OL\d+W$/i.test(trimmed) ? trimmed.toUpperCase() : undefined;
}

export function extractMatchYear(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toUpperCase() === 'N/A') return undefined;
  const match = /(\d{4})/.exec(trimmed);
  return match ? match[1] : undefined;
}

/**
 * Returns true if two items represent the same title:
 * - Must have the same type
 * - Either (i) both have the same imdbId (movie/TV) or olWorkKey (book),
 *   or (ii) their normalized titles are equal and, when BOTH have a release year,
 *   the years are equal.
 */
export function isSameTitle(a: MatchableTitle, b: MatchableTitle): boolean {
  if (a.type !== b.type) return false;

  if (a.type === 'book') {
    const keyA = normalizeOlWorkKey(a.olWorkKey);
    const keyB = normalizeOlWorkKey(b.olWorkKey);
    if (keyA && keyB && keyA === keyB) {
      return true;
    }
  } else {
    const imdbA = normalizeImdbId(a.imdbId);
    const imdbB = normalizeImdbId(b.imdbId);
    if (imdbA && imdbB && imdbA === imdbB) {
      return true;
    }
  }

  const normA = a.titleKey || normalizeTitle(a.title);
  const normB = b.titleKey || normalizeTitle(b.title);
  if (!normA || !normB || normA !== normB) {
    return false;
  }

  const yearA = extractMatchYear(a.releaseYear);
  const yearB = extractMatchYear(b.releaseYear);
  if (yearA && yearB) {
    return yearA === yearB;
  }

  return true;
}

export function sortEntriesMostRecent(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) => {
    const dateCmp = (b.consumedAt ?? '').localeCompare(a.consumedAt ?? '');
    if (dateCmp !== 0) return dateCmp;
    return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
  });
}

/**
 * Always computes fresh from IndexedDB. Returns the most recent recorded entry
 * matching `item` whose date falls in `year`, or null if none exists.
 */
export async function findSameYearDuplicate(
  item: MatchableTitle,
  year: number,
  excludeId?: string
): Promise<Entry | null> {
  if (!Number.isInteger(year) || year <= 0) return null;
  const matches = await findMatchingEntriesInDb(item, excludeId);
  const sameYear = matches.filter((entry) => getEntryYear(entry.consumedAt) === year);
  return sameYear[0] ?? null;
}

/**
 * Always computes fresh from IndexedDB. Returns all matching recorded entries
 * from years other than `year`, sorted most recent first.
 */
export async function findOtherYearMatches(
  item: MatchableTitle,
  year: number
): Promise<Entry[]> {
  const matches = await findMatchingEntriesInDb(item);
  if (!Number.isInteger(year) || year <= 0) return matches;
  return matches.filter((entry) => getEntryYear(entry.consumedAt) !== year);
}

/**
 * Returns the sorted, deduplicated union of two TV watchedSeasons lists.
 */
export function mergeWatchedSeasons(
  existing?: number[],
  incoming?: number[]
): number[] | undefined {
  const merged = new Set<number>();
  for (const s of existing ?? []) {
    if (Number.isInteger(s) && s > 0) merged.add(s);
  }
  for (const s of incoming ?? []) {
    if (Number.isInteger(s) && s > 0) merged.add(s);
  }
  if (merged.size === 0) return undefined;
  return Array.from(merged).sort((a, b) => a - b);
}

function isEmptyString(value: string | undefined): boolean {
  return !value || value.trim().length === 0;
}

function isEmptyArray<T>(value: T[] | undefined): boolean {
  return !value || value.length === 0;
}

function isMissingNumber(value: number | undefined): boolean {
  return value === undefined || value === null || Number.isNaN(value) || value <= 0;
}

/**
 * Returns a copy of `existing` with ONLY empty/missing metadata fields filled
 * from `incoming`. Existing populated values are never overwritten.
 */
export function mergeEmptyEntryFields(
  existing: Entry,
  incoming: Partial<Entry>
): Entry {
  const merged: Entry = { ...existing };

  if (isEmptyString(merged.posterUrl) && !isEmptyString(incoming.posterUrl)) {
    merged.posterUrl = incoming.posterUrl;
  }
  if (isEmptyString(merged.externalId) && !isEmptyString(incoming.externalId)) {
    merged.externalId = incoming.externalId!;
  }
  if (merged.source === 'manual' && incoming.source && incoming.source !== 'manual') {
    merged.source = incoming.source;
  }
  if (isEmptyString(merged.releaseYear) && !isEmptyString(incoming.releaseYear)) {
    merged.releaseYear = incoming.releaseYear;
  }
  if (isEmptyString(merged.creator) && !isEmptyString(incoming.creator)) {
    merged.creator = incoming.creator;
  }
  if (isEmptyString(merged.watchedLanguage) && !isEmptyString(incoming.watchedLanguage)) {
    merged.watchedLanguage = incoming.watchedLanguage;
  }
  if (isEmptyArray(merged.languages) && !isEmptyArray(incoming.languages)) {
    merged.languages = [...incoming.languages!];
  }

  if (merged.type === 'book') {
    if (isMissingNumber(merged.pageCount) && !isMissingNumber(incoming.pageCount)) {
      merged.pageCount = incoming.pageCount;
    }
    if (isEmptyString(merged.description) && !isEmptyString(incoming.description)) {
      merged.description = incoming.description;
    }
    if (isEmptyString(merged.publisher) && !isEmptyString(incoming.publisher)) {
      merged.publisher = incoming.publisher;
    }
    if (isEmptyString(merged.isbn) && !isEmptyString(incoming.isbn)) {
      merged.isbn = incoming.isbn;
    }
    if (isMissingNumber(merged.coverId) && !isMissingNumber(incoming.coverId)) {
      merged.coverId = incoming.coverId;
    }
    if (isEmptyString(merged.coverEditionKey) && !isEmptyString(incoming.coverEditionKey)) {
      merged.coverEditionKey = incoming.coverEditionKey;
    }
    if (isEmptyArray(merged.subjects) && !isEmptyArray(incoming.subjects)) {
      merged.subjects = incoming.subjects!.slice(0, 5);
    }
    if (isMissingNumber(merged.olRating) && !isMissingNumber(incoming.olRating)) {
      merged.olRating = incoming.olRating;
    }
    if (isMissingNumber(merged.olRatingCount) && !isMissingNumber(incoming.olRatingCount)) {
      merged.olRatingCount = incoming.olRatingCount;
    }
    if (isEmptyArray(merged.authors) && !isEmptyArray(incoming.authors)) {
      merged.authors = [...incoming.authors!];
    }
    if (isEmptyString(merged.olWorkKey) && !isEmptyString(incoming.olWorkKey)) {
      merged.olWorkKey = incoming.olWorkKey;
    }
  } else {
    if (isMissingNumber(merged.runtimeMinutes) && !isMissingNumber(incoming.runtimeMinutes)) {
      merged.runtimeMinutes = incoming.runtimeMinutes;
    }
    if (merged.type === 'tv') {
      if (isMissingNumber(merged.totalSeasons) && !isMissingNumber(incoming.totalSeasons)) {
        merged.totalSeasons = incoming.totalSeasons;
      }
      if (isMissingNumber(merged.totalEpisodes) && !isMissingNumber(incoming.totalEpisodes)) {
        merged.totalEpisodes = incoming.totalEpisodes;
      }
    }
    if (isEmptyString(merged.imdbId) && !isEmptyString(incoming.imdbId)) {
      merged.imdbId = incoming.imdbId;
    }
    if (isEmptyString(merged.plot) && !isEmptyString(incoming.plot)) {
      merged.plot = incoming.plot;
    }
    if (isEmptyString(merged.director) && !isEmptyString(incoming.director)) {
      merged.director = incoming.director;
    }
    if (isEmptyArray(merged.writers) && !isEmptyArray(incoming.writers)) {
      merged.writers = [...incoming.writers!];
    }
    if (isEmptyArray(merged.actors) && !isEmptyArray(incoming.actors)) {
      merged.actors = [...incoming.actors!];
    }
    if (isEmptyArray(merged.genres) && !isEmptyArray(incoming.genres)) {
      merged.genres = [...incoming.genres!];
    }
    if (isEmptyString(merged.imdbRating) && !isEmptyString(incoming.imdbRating)) {
      merged.imdbRating = incoming.imdbRating;
    }
    if (isEmptyString(merged.imdbVotes) && !isEmptyString(incoming.imdbVotes)) {
      merged.imdbVotes = incoming.imdbVotes;
    }
  }

  return merged;
}

export function findMatchingWishlistItems(
  candidate: MatchableTitle,
  wishlist: WishlistItem[]
): WishlistItem[] {
  if (
    !normalizeTitle(candidate.title) &&
    !candidate.titleKey &&
    !candidate.imdbId &&
    !candidate.olWorkKey
  ) {
    return [];
  }
  return wishlist.filter((item) => isSameTitle(candidate, item));
}

export function findMatchingRecordedEntries(
  candidate: MatchableTitle,
  entries: Entry[],
  excludeId?: string
): Entry[] {
  if (
    !normalizeTitle(candidate.title) &&
    !candidate.titleKey &&
    !candidate.imdbId &&
    !candidate.olWorkKey
  ) {
    return [];
  }
  const matches = entries.filter(
    (entry) => entry.id !== excludeId && isSameTitle(candidate, entry)
  );
  return sortEntriesMostRecent(matches);
}

/**
 * Fast O(1)-indexed lookup structure for checking wishlist items against all
 * recorded entries without scanning the full list for every tile.
 */
export interface EntryMatchIndex {
  byImdbId: Map<string, Entry[]>;
  byOlWorkKey: Map<string, Entry[]>;
  byTitleKey: Map<string, Entry[]>;
}

export function buildEntryMatchIndex(entries: Entry[]): EntryMatchIndex {
  const byImdbId = new Map<string, Entry[]>();
  const byOlWorkKey = new Map<string, Entry[]>();
  const byTitleKey = new Map<string, Entry[]>();

  const push = (map: Map<string, Entry[]>, key: string, entry: Entry) => {
    const list = map.get(key);
    if (list) {
      list.push(entry);
    } else {
      map.set(key, [entry]);
    }
  };

  for (const entry of entries) {
    const key = entry.titleKey || normalizeTitle(entry.title);
    if (key) {
      push(byTitleKey, `${entry.type}:${key}`, entry);
    }
    if (entry.type === 'book') {
      const workKey = normalizeOlWorkKey(entry.olWorkKey);
      if (workKey) push(byOlWorkKey, workKey, entry);
    } else {
      const imdb = normalizeImdbId(entry.imdbId);
      if (imdb) push(byImdbId, `${entry.type}:${imdb}`, entry);
    }
  }

  return { byImdbId, byOlWorkKey, byTitleKey };
}

export function findMatchesInIndex(
  candidate: MatchableTitle,
  index: EntryMatchIndex,
  excludeId?: string
): Entry[] {
  const seen = new Map<string, Entry>();
  const addCandidates = (list?: Entry[]) => {
    if (!list) return;
    for (const entry of list) {
      if (entry.id === excludeId || seen.has(entry.id)) continue;
      if (isSameTitle(candidate, entry)) {
        seen.set(entry.id, entry);
      }
    }
  };

  if (candidate.type === 'book') {
    const workKey = normalizeOlWorkKey(candidate.olWorkKey);
    if (workKey) addCandidates(index.byOlWorkKey.get(workKey));
  } else {
    const imdb = normalizeImdbId(candidate.imdbId);
    if (imdb) addCandidates(index.byImdbId.get(`${candidate.type}:${imdb}`));
  }

  const titleKey = candidate.titleKey || normalizeTitle(candidate.title);
  if (titleKey) {
    addCandidates(index.byTitleKey.get(`${candidate.type}:${titleKey}`));
  }

  if (seen.size === 0) return [];
  return sortEntriesMostRecent(Array.from(seen.values()));
}

export function isWishlistItemLinked(item: WishlistItem): boolean {
  return Boolean(
    (item.source && item.source !== 'manual') ||
      item.imdbId?.trim() ||
      item.olWorkKey?.trim() ||
      (item.externalId && item.externalId.trim().length > 0)
  );
}
