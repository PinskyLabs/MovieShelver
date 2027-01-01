import { getOmdbDetailsByImdbId } from '../api/providers/omdb';
import { getOpenLibraryWorkTitle } from '../api/providers/openlibrary';
import { fetchEntryDetails } from '../api/suggestions';
import { CONFIG } from '../config';
import { getSampleEntryMetadata, getSampleWishlistMetadata } from '../data/sampleData';
import {
  db,
  getCachedBookDetails,
  getCachedOmdbDetails,
  updateEntryFields,
  updateWishlistItemFields,
} from '../db';
import type { Entry, EntryDetails, Suggestion, WishlistItem } from '../types';
import { normalizePosterUrl } from './format';
import { normalizeTitle } from './match';

export function isSampleItem(
  item: { id: string; isSample?: boolean } | null | undefined
): boolean {
  if (!item) return false;
  return Boolean(item.isSample || item.id.startsWith('sample-'));
}

export function isTrustedLink(
  item: { linkState?: Entry['linkState'] } | null | undefined
): boolean {
  return item?.linkState === 'picked' || item?.linkState === 'manual';
}

export function hasAnyLinkedData(item: Entry | WishlistItem): boolean {
  if (isSampleItem(item)) return false;
  if (item.source && item.source !== 'manual') return true;
  if (item.externalId?.trim()) return true;
  if (item.imdbId?.trim() || item.olWorkKey?.trim()) return true;
  if (item.posterUrl || item.coverId || item.coverEditionKey) return true;
  if (item.metaTitle) return true;
  return false;
}

export function shouldHideItemArtwork(
  item: { id: string; isSample?: boolean; linkState?: Entry['linkState'] } | null | undefined,
  typeHidden: boolean
): boolean {
  if (typeHidden) return true;
  if (!item) return false;
  if (isSampleItem(item)) return true;
  if (item.linkState === 'unresolved') return true;
  return false;
}

/**
 * Clears all linked/fetched metadata fields on an Entry while keeping every
 * user-entered field (rating, consumedAt, remarks, watchedLanguage, rewatchable,
 * watchedSeasons, title).
 */
export function buildUnlinkedEntryPatch(): Partial<Entry> {
  return {
    source: 'manual',
    externalId: '',
    linkState: 'none',
    metaTitle: undefined,
    needsRefresh: undefined,
    posterUrl: undefined,
    imdbId: undefined,
    plot: undefined,
    director: undefined,
    writers: undefined,
    actors: undefined,
    genres: undefined,
    imdbRating: undefined,
    imdbVotes: undefined,
    runtimeMinutes: undefined,
    totalSeasons: undefined,
    totalEpisodes: undefined,
    olWorkKey: undefined,
    coverId: undefined,
    coverEditionKey: undefined,
    isbn: undefined,
    description: undefined,
    publisher: undefined,
    subjects: undefined,
    olRating: undefined,
    olRatingCount: undefined,
    authors: undefined,
    pageCount: undefined,
    languages: undefined,
    creator: undefined,
    releaseYear: undefined,
  };
}

/**
 * Clears all linked/fetched metadata fields on a WishlistItem while keeping
 * user-entered fields (title, type, priority, recordedAt).
 */
export function buildUnlinkedWishlistPatch(): Partial<WishlistItem> {
  return {
    source: 'manual',
    externalId: undefined,
    linkState: 'none',
    metaTitle: undefined,
    posterUrl: undefined,
    imdbId: undefined,
    plot: undefined,
    director: undefined,
    writers: undefined,
    actors: undefined,
    genres: undefined,
    imdbRating: undefined,
    imdbVotes: undefined,
    runtimeMinutes: undefined,
    totalSeasons: undefined,
    totalEpisodes: undefined,
    olWorkKey: undefined,
    coverId: undefined,
    coverEditionKey: undefined,
    isbn: undefined,
    description: undefined,
    publisher: undefined,
    subjects: undefined,
    olRating: undefined,
    olRatingCount: undefined,
    authors: undefined,
    pageCount: undefined,
    languages: undefined,
    creator: undefined,
    releaseYear: undefined,
  };
}

export function buildEntryPatchFromSuggestion(
  item: Entry,
  suggestion: Suggestion,
  details?: EntryDetails | null
): Partial<Entry> {
  const base = buildUnlinkedEntryPatch();
  const isBook = item.type === 'book';
  const imdbId = !isBook ? details?.imdbId ?? suggestion.imdbId : undefined;
  const olWorkKey = isBook ? details?.olWorkKey ?? suggestion.olWorkKey : undefined;
  const externalId = isBook
    ? olWorkKey
      ? `ol-${olWorkKey}`
      : suggestion.externalId
    : imdbId ?? suggestion.externalId;

  return {
    ...base,
    source: suggestion.source,
    externalId,
    linkState: 'manual',
    metaTitle: details?.metaTitle ?? details?.title ?? suggestion.title,
    isSample: undefined,
    posterUrl: normalizePosterUrl(details?.posterUrl ?? suggestion.posterUrl),
    releaseYear: details?.releaseYear ?? suggestion.releaseYear,
    creator: details?.creator ?? suggestion.creator,
    languages:
      details?.languages && details.languages.length > 0
        ? details.languages
        : suggestion.languages,
    runtimeMinutes: isBook ? undefined : details?.runtimeMinutes ?? suggestion.runtimeMinutes,
    totalSeasons:
      item.type === 'tv' ? details?.totalSeasons ?? suggestion.totalSeasons : undefined,
    totalEpisodes:
      item.type === 'tv' ? details?.totalEpisodes ?? suggestion.totalEpisodes : undefined,
    pageCount: isBook ? details?.pageCount ?? suggestion.pageCount : undefined,
    imdbId,
    plot: isBook ? undefined : details?.plot,
    director: isBook ? undefined : details?.director,
    writers: isBook ? undefined : details?.writers,
    actors: isBook ? undefined : details?.actors,
    genres: isBook ? undefined : details?.genres,
    imdbRating: isBook ? undefined : details?.imdbRating,
    imdbVotes: isBook ? undefined : details?.imdbVotes,
    olWorkKey,
    coverId: isBook ? details?.coverId ?? suggestion.coverId : undefined,
    coverEditionKey: isBook ? details?.coverEditionKey ?? suggestion.coverEditionKey : undefined,
    isbn: isBook ? details?.isbn ?? suggestion.isbn : undefined,
    description: isBook ? details?.description : undefined,
    publisher: isBook ? details?.publisher : undefined,
    subjects: isBook ? details?.subjects?.slice(0, 5) : undefined,
    olRating: isBook ? details?.olRating : undefined,
    olRatingCount: isBook ? details?.olRatingCount : undefined,
    authors: isBook ? details?.authors : undefined,
  };
}

export function buildWishlistPatchFromSuggestion(
  item: WishlistItem,
  suggestion: Suggestion,
  details?: EntryDetails | null
): Partial<WishlistItem> {
  const base = buildUnlinkedWishlistPatch();
  const isBook = item.type === 'book';
  const imdbId = !isBook ? details?.imdbId ?? suggestion.imdbId : undefined;
  const olWorkKey = isBook ? details?.olWorkKey ?? suggestion.olWorkKey : undefined;
  const externalId = isBook
    ? olWorkKey
      ? `ol-${olWorkKey}`
      : suggestion.externalId
    : imdbId ?? suggestion.externalId;

  return {
    ...base,
    source: suggestion.source,
    externalId,
    linkState: 'manual',
    metaTitle: details?.metaTitle ?? details?.title ?? suggestion.title,
    isSample: undefined,
    posterUrl: normalizePosterUrl(details?.posterUrl ?? suggestion.posterUrl),
    releaseYear: details?.releaseYear ?? suggestion.releaseYear,
    creator: details?.creator ?? suggestion.creator,
    languages:
      details?.languages && details.languages.length > 0
        ? details.languages
        : suggestion.languages,
    runtimeMinutes: isBook ? undefined : details?.runtimeMinutes ?? suggestion.runtimeMinutes,
    totalSeasons:
      item.type === 'tv' ? details?.totalSeasons ?? suggestion.totalSeasons : undefined,
    totalEpisodes:
      item.type === 'tv' ? details?.totalEpisodes ?? suggestion.totalEpisodes : undefined,
    pageCount: isBook ? details?.pageCount ?? suggestion.pageCount : undefined,
    imdbId,
    plot: isBook ? undefined : details?.plot,
    director: isBook ? undefined : details?.director,
    writers: isBook ? undefined : details?.writers,
    actors: isBook ? undefined : details?.actors,
    genres: isBook ? undefined : details?.genres,
    imdbRating: isBook ? undefined : details?.imdbRating,
    imdbVotes: isBook ? undefined : details?.imdbVotes,
    olWorkKey,
    coverId: isBook ? details?.coverId ?? suggestion.coverId : undefined,
    coverEditionKey: isBook ? details?.coverEditionKey ?? suggestion.coverEditionKey : undefined,
    isbn: isBook ? details?.isbn ?? suggestion.isbn : undefined,
    description: isBook ? details?.description : undefined,
    publisher: isBook ? details?.publisher : undefined,
    subjects: isBook ? details?.subjects?.slice(0, 5) : undefined,
    olRating: isBook ? details?.olRating : undefined,
    olRatingCount: isBook ? details?.olRatingCount : undefined,
    authors: isBook ? details?.authors : undefined,
  };
}

export interface LinkRecheckProgress {
  done: number;
  total: number;
  currentTitle?: string;
}

export interface LinkRecheckResult {
  checked: number;
  fixed: number;
  needsLinking: number;
  summary: string;
}

async function clearStaleBookCache(workKey?: string): Promise<void> {
  if (!workKey) return;
  const clean = workKey.trim().replace(/^ol-/i, '').replace(/^\/?works\//i, '').toLowerCase();
  if (!clean) return;
  try {
    await db.bookDetailsCache.delete(clean);
    await db.bookCoverCache.delete(`work:${clean}`);
  } catch {
    // Non-fatal
  }
}

async function waitForRateLimit(lastNetworkAtRef: { value: number }): Promise<void> {
  const elapsed = Date.now() - lastNetworkAtRef.value;
  if (lastNetworkAtRef.value > 0 && elapsed < 1000) {
    await new Promise((resolve) => window.setTimeout(resolve, 1000 - elapsed));
  }
  lastNetworkAtRef.value = Date.now();
}

function stripSubtitle(value: string): string {
  // Remove subtitles after a colon or dash (e.g. "Title: Subtitle", "Title - Part II")
  const split = value.split(/[:–—]|\s+-\s+/);
  return (split[0] ?? value).trim();
}

function getTitleVariants(raw: string): string[] {
  const variants = new Set<string>();
  const add = (candidate: string) => {
    const norm = normalizeTitle(candidate);
    if (norm) variants.add(norm);
  };

  add(raw);
  add(stripSubtitle(raw));

  // Strip parenthetical qualifiers like "(US)" or "(2020)"
  const withoutParens = raw.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  add(withoutParens);
  add(stripSubtitle(withoutParens));

  // Alternate titles separated by "/", "aka", or "a.k.a."
  for (const part of raw.split(/\s*\/\s*|\s+a\.?k\.?a\.?\s+/i)) {
    add(part);
    add(stripSubtitle(part));
  }

  return Array.from(variants);
}

function extractSimpleYear(raw?: string): string | undefined {
  if (!raw) return undefined;
  const match = /(\d{4})/.exec(raw);
  return match ? match[1] : undefined;
}

function titlesMatchStrictly(entryTitle: string, recordTitle: string): boolean {
  const a = normalizeTitle(entryTitle);
  const b = normalizeTitle(recordTitle);
  return Boolean(a && b && a === b);
}

function titlesMatchLeniently(
  entryTitle: string,
  recordTitle: string,
  entryYear?: string,
  recordYear?: string,
  hasImdbId?: boolean
): boolean {
  // When both share a valid year and imdbId exists, treat it as the same title
  const yA = extractSimpleYear(entryYear);
  const yB = extractSimpleYear(recordYear);
  if (hasImdbId && yA && yB && yA === yB) {
    return true;
  }

  const variantsA = getTitleVariants(entryTitle);
  const variantsB = new Set(getTitleVariants(recordTitle));
  for (const v of variantsA) {
    if (variantsB.has(v)) return true;
  }

  return false;
}

/**
 * Re-checks linked details across entries and wishlist items:
 * - Every sample entry is restored to its clean built-in metadata with no network call or artwork.
 * - Movie/TV entries that have an imdbId (especially picked or manual links) are NEVER unlinked
 *   and their data/posterUrl are NEVER cleared.
 * - For automatic title-search links, accepts small title differences (punctuation, subtitles,
 *   alternate titles, or matching year with imdbId).
 * - If something looks wrong, leaves existing data untouched and adds it to the "needs linking"
 *   summary instead of clearing its data or posterUrl.
 * Processes network requests at most 1 per second.
 */
export async function recheckLinkedDetails(options?: {
  onProgress?: (progress: LinkRecheckProgress) => void;
  isCancelled?: () => boolean;
}): Promise<LinkRecheckResult> {
  const [entries, wishlist] = await Promise.all([db.entries.toArray(), db.wishlist.toArray()]);

  const entryTargets = entries.filter((entry) => {
    if (isSampleItem(entry)) return true;
    // Trust picked/manual movie/TV entries with an imdbId
    if (entry.type !== 'book' && entry.imdbId?.trim() && isTrustedLink(entry)) return false;
    if (entry.linkState === 'auto') return true;
    if (!entry.linkState && hasAnyLinkedData(entry)) return true;
    return false;
  });

  const wishlistTargets = wishlist.filter((item) => {
    if (isSampleItem(item)) return true;
    if (item.type !== 'book' && item.imdbId?.trim() && isTrustedLink(item)) return false;
    if (item.linkState === 'auto') return true;
    if (!item.linkState && hasAnyLinkedData(item)) return true;
    return false;
  });

  const total = entryTargets.length + wishlistTargets.length;
  let done = 0;
  let fixed = 0;
  let needsLinking = 0;
  const lastNetworkAt = { value: 0 };

  const resolveRecordIdentity = async (
    item: Entry | WishlistItem
  ): Promise<{ title: string; year?: string } | null> => {
    if (item.metaTitle?.trim()) {
      return { title: item.metaTitle.trim(), year: item.releaseYear };
    }

    if (item.type === 'book' && item.olWorkKey) {
      const cached = await getCachedBookDetails(item.olWorkKey);
      if (cached?.metaTitle?.trim() || cached?.title?.trim()) {
        return {
          title: (cached.metaTitle ?? cached.title ?? '').trim(),
          year: cached.releaseYear,
        };
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
      await waitForRateLimit(lastNetworkAt);
      const workTitle = await getOpenLibraryWorkTitle(item.olWorkKey);
      return workTitle ? { title: workTitle, year: item.releaseYear } : null;
    }

    if (item.type !== 'book' && item.imdbId && CONFIG.OMDB_API_KEY) {
      const cached = await getCachedOmdbDetails(item.imdbId);
      if (cached?.metaTitle?.trim() || cached?.title?.trim()) {
        return {
          title: (cached.metaTitle ?? cached.title ?? '').trim(),
          year: cached.releaseYear,
        };
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
      await waitForRateLimit(lastNetworkAt);
      const details = await getOmdbDetailsByImdbId(item.imdbId);
      const title = (details?.metaTitle ?? details?.title ?? '').trim();
      return title ? { title, year: details?.releaseYear } : null;
    }

    return null;
  };

  for (const entry of entryTargets) {
    if (options?.isCancelled?.()) break;
    options?.onProgress?.({ done, total, currentTitle: entry.title });

    if (isSampleItem(entry)) {
      const canonical = getSampleEntryMetadata(entry.id);
      const hadBadLink =
        Boolean(entry.olWorkKey) ||
        Boolean(entry.imdbId) ||
        Boolean(entry.posterUrl) ||
        Boolean(entry.coverId) ||
        Boolean(entry.coverEditionKey) ||
        !entry.isSample ||
        entry.linkState !== 'none' ||
        (canonical?.creator && entry.creator !== canonical.creator) ||
        (canonical?.releaseYear && entry.releaseYear !== canonical.releaseYear) ||
        (canonical?.description && entry.description !== canonical.description);

      if (hadBadLink) {
        if (entry.type === 'book' && entry.olWorkKey) {
          await clearStaleBookCache(entry.olWorkKey);
        }
        const patch: Partial<Entry> = {
          ...buildUnlinkedEntryPatch(),
          ...(canonical ?? {}),
          isSample: true,
          source: 'manual',
          externalId: '',
          linkState: 'none',
          metaTitle: undefined,
        };
        await updateEntryFields(entry.id, patch);
        fixed += 1;
      }
      done += 1;
      options?.onProgress?.({ done, total, currentTitle: entry.title });
      continue;
    }

    // Never unlink or clear data of a movie or TV entry that has an imdbId
    const hasImdbId = entry.type !== 'book' && Boolean(entry.imdbId?.trim());

    try {
      const identity = await resolveRecordIdentity(entry);
      if (identity?.title) {
        const matches =
          entry.type !== 'book'
            ? titlesMatchLeniently(
                entry.title,
                identity.title,
                entry.releaseYear,
                identity.year,
                hasImdbId
              )
            : titlesMatchStrictly(entry.title, identity.title);

        if (matches) {
          if (entry.metaTitle !== identity.title) {
            await updateEntryFields(entry.id, { metaTitle: identity.title });
          }
        } else {
          // Leave existing data and posterUrl intact; flag for review in summary
          needsLinking += 1;
        }
      } else if (
        !hasImdbId &&
        !(entry.type === 'book' && entry.olWorkKey?.trim()) &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        // Entry has no external ID yet: try strict resolver once, never clearing existing fields
        await waitForRateLimit(lastNetworkAt);
        const strictDetails = await fetchEntryDetails(
          entry.type,
          '',
          entry.title,
          undefined,
          entry.releaseYear,
          { author: entry.type === 'book' ? entry.creator : undefined }
        );
        if (
          strictDetails &&
          strictDetails.title &&
          (entry.type !== 'book'
            ? titlesMatchLeniently(
                entry.title,
                strictDetails.title,
                entry.releaseYear,
                strictDetails.releaseYear,
                Boolean(strictDetails.imdbId)
              )
            : titlesMatchStrictly(entry.title, strictDetails.title))
        ) {
          await updateEntryFields(entry.id, {
            source: strictDetails.source ?? (entry.type === 'book' ? 'openlibrary' : 'omdb'),
            externalId:
              strictDetails.externalId ??
              strictDetails.imdbId ??
              (strictDetails.olWorkKey ? `ol-${strictDetails.olWorkKey}` : entry.externalId),
            linkState: 'auto',
            metaTitle: strictDetails.metaTitle ?? strictDetails.title,
            posterUrl: normalizePosterUrl(strictDetails.posterUrl) ?? entry.posterUrl,
            releaseYear: entry.releaseYear ?? strictDetails.releaseYear,
            creator: entry.creator ?? strictDetails.creator,
            languages:
              entry.languages && entry.languages.length > 0
                ? entry.languages
                : strictDetails.languages,
            runtimeMinutes:
              entry.type === 'book'
                ? undefined
                : entry.runtimeMinutes ?? strictDetails.runtimeMinutes,
            totalSeasons:
              entry.type === 'tv' ? entry.totalSeasons ?? strictDetails.totalSeasons : undefined,
            totalEpisodes:
              entry.type === 'tv' ? entry.totalEpisodes ?? strictDetails.totalEpisodes : undefined,
            pageCount:
              entry.type === 'book' ? entry.pageCount ?? strictDetails.pageCount : undefined,
            imdbId: entry.type === 'book' ? undefined : entry.imdbId ?? strictDetails.imdbId,
            plot: entry.type === 'book' ? undefined : entry.plot ?? strictDetails.plot,
            director:
              entry.type === 'book' ? undefined : entry.director ?? strictDetails.director,
            writers: entry.type === 'book' ? undefined : entry.writers ?? strictDetails.writers,
            actors: entry.type === 'book' ? undefined : entry.actors ?? strictDetails.actors,
            genres: entry.type === 'book' ? undefined : entry.genres ?? strictDetails.genres,
            imdbRating:
              entry.type === 'book' ? undefined : entry.imdbRating ?? strictDetails.imdbRating,
            imdbVotes:
              entry.type === 'book' ? undefined : entry.imdbVotes ?? strictDetails.imdbVotes,
            olWorkKey:
              entry.type === 'book' ? entry.olWorkKey ?? strictDetails.olWorkKey : undefined,
            coverId: entry.type === 'book' ? entry.coverId ?? strictDetails.coverId : undefined,
            coverEditionKey:
              entry.type === 'book'
                ? entry.coverEditionKey ?? strictDetails.coverEditionKey
                : undefined,
            isbn: entry.type === 'book' ? entry.isbn ?? strictDetails.isbn : undefined,
            description:
              entry.type === 'book' ? entry.description ?? strictDetails.description : undefined,
            publisher:
              entry.type === 'book' ? entry.publisher ?? strictDetails.publisher : undefined,
            subjects:
              entry.type === 'book'
                ? entry.subjects ?? strictDetails.subjects?.slice(0, 5)
                : undefined,
            olRating: entry.type === 'book' ? entry.olRating ?? strictDetails.olRating : undefined,
            olRatingCount:
              entry.type === 'book' ? entry.olRatingCount ?? strictDetails.olRatingCount : undefined,
            authors: entry.type === 'book' ? entry.authors ?? strictDetails.authors : undefined,
          });
          fixed += 1;
        } else {
          needsLinking += 1;
        }
      }
    } catch {
      // Keep existing data intact and continue processing remaining entries
    }

    done += 1;
    options?.onProgress?.({ done, total, currentTitle: entry.title });
  }

  for (const item of wishlistTargets) {
    if (options?.isCancelled?.()) break;
    options?.onProgress?.({ done, total, currentTitle: item.title });

    if (isSampleItem(item)) {
      const canonical = getSampleWishlistMetadata(item.id);
      const hadBadLink =
        Boolean(item.olWorkKey) ||
        Boolean(item.imdbId) ||
        Boolean(item.posterUrl) ||
        Boolean(item.coverId) ||
        Boolean(item.coverEditionKey) ||
        !item.isSample ||
        item.linkState !== 'none';

      if (hadBadLink) {
        if (item.type === 'book' && item.olWorkKey) {
          await clearStaleBookCache(item.olWorkKey);
        }
        const patch: Partial<WishlistItem> = {
          ...buildUnlinkedWishlistPatch(),
          ...(canonical ?? {}),
          isSample: true,
          source: 'manual',
          externalId: undefined,
          linkState: 'none',
          metaTitle: undefined,
        };
        await updateWishlistItemFields(item.id, patch);
        fixed += 1;
      }
      done += 1;
      options?.onProgress?.({ done, total, currentTitle: item.title });
      continue;
    }

    const hasImdbId = item.type !== 'book' && Boolean(item.imdbId?.trim());

    try {
      const identity = await resolveRecordIdentity(item);
      if (identity?.title) {
        const matches =
          item.type !== 'book'
            ? titlesMatchLeniently(
                item.title,
                identity.title,
                item.releaseYear,
                identity.year,
                hasImdbId
              )
            : titlesMatchStrictly(item.title, identity.title);

        if (matches) {
          if (item.metaTitle !== identity.title) {
            await updateWishlistItemFields(item.id, { metaTitle: identity.title });
          }
        } else {
          // Leave existing data and posterUrl intact; flag for review in summary
          needsLinking += 1;
        }
      } else if (
        !hasImdbId &&
        !(item.type === 'book' && item.olWorkKey?.trim()) &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        await waitForRateLimit(lastNetworkAt);
        const strictDetails = await fetchEntryDetails(
          item.type,
          '',
          item.title,
          undefined,
          item.releaseYear,
          { author: item.type === 'book' ? item.creator : undefined }
        );
        if (
          strictDetails &&
          strictDetails.title &&
          (item.type !== 'book'
            ? titlesMatchLeniently(
                item.title,
                strictDetails.title,
                item.releaseYear,
                strictDetails.releaseYear,
                Boolean(strictDetails.imdbId)
              )
            : titlesMatchStrictly(item.title, strictDetails.title))
        ) {
          await updateWishlistItemFields(item.id, {
            source: strictDetails.source ?? (item.type === 'book' ? 'openlibrary' : 'omdb'),
            externalId:
              strictDetails.externalId ??
              strictDetails.imdbId ??
              (strictDetails.olWorkKey ? `ol-${strictDetails.olWorkKey}` : item.externalId),
            linkState: 'auto',
            metaTitle: strictDetails.metaTitle ?? strictDetails.title,
            posterUrl: normalizePosterUrl(strictDetails.posterUrl) ?? item.posterUrl,
            releaseYear: item.releaseYear ?? strictDetails.releaseYear,
            creator: item.creator ?? strictDetails.creator,
            languages:
              item.languages && item.languages.length > 0
                ? item.languages
                : strictDetails.languages,
            runtimeMinutes:
              item.type === 'book'
                ? undefined
                : item.runtimeMinutes ?? strictDetails.runtimeMinutes,
            totalSeasons:
              item.type === 'tv' ? item.totalSeasons ?? strictDetails.totalSeasons : undefined,
            totalEpisodes:
              item.type === 'tv' ? item.totalEpisodes ?? strictDetails.totalEpisodes : undefined,
            pageCount:
              item.type === 'book' ? item.pageCount ?? strictDetails.pageCount : undefined,
            imdbId: item.type === 'book' ? undefined : item.imdbId ?? strictDetails.imdbId,
            plot: item.type === 'book' ? undefined : item.plot ?? strictDetails.plot,
            director:
              item.type === 'book' ? undefined : item.director ?? strictDetails.director,
            writers: item.type === 'book' ? undefined : item.writers ?? strictDetails.writers,
            actors: item.type === 'book' ? undefined : item.actors ?? strictDetails.actors,
            genres: item.type === 'book' ? undefined : item.genres ?? strictDetails.genres,
            imdbRating:
              item.type === 'book' ? undefined : item.imdbRating ?? strictDetails.imdbRating,
            imdbVotes:
              item.type === 'book' ? undefined : item.imdbVotes ?? strictDetails.imdbVotes,
            olWorkKey:
              item.type === 'book' ? item.olWorkKey ?? strictDetails.olWorkKey : undefined,
            coverId: item.type === 'book' ? item.coverId ?? strictDetails.coverId : undefined,
            coverEditionKey:
              item.type === 'book'
                ? item.coverEditionKey ?? strictDetails.coverEditionKey
                : undefined,
            isbn: item.type === 'book' ? item.isbn ?? strictDetails.isbn : undefined,
            description:
              item.type === 'book' ? item.description ?? strictDetails.description : undefined,
            publisher:
              item.type === 'book' ? item.publisher ?? strictDetails.publisher : undefined,
            subjects:
              item.type === 'book'
                ? item.subjects ?? strictDetails.subjects?.slice(0, 5)
                : undefined,
            olRating: item.type === 'book' ? item.olRating ?? strictDetails.olRating : undefined,
            olRatingCount:
              item.type === 'book' ? item.olRatingCount ?? strictDetails.olRatingCount : undefined,
            authors: item.type === 'book' ? item.authors ?? strictDetails.authors : undefined,
          });
          fixed += 1;
        } else {
          needsLinking += 1;
        }
      }
    } catch {
      // Keep existing data intact and continue processing remaining items
    }

    done += 1;
    options?.onProgress?.({ done, total, currentTitle: item.title });
  }

  const label = total === 1 ? 'entry' : 'entries';
  const summary =
    total === 0
      ? 'Checked 0 entries: nothing needed fixing.'
      : `Checked ${total} ${label}: ${fixed} fixed, ${needsLinking} needs linking.`;

  return {
    checked: total,
    fixed,
    needsLinking,
    summary,
  };
}
