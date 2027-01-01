import { getOmdbDetailsByImdbId } from '../api/providers/omdb';
import { getOpenLibraryWorkTitle } from '../api/providers/openlibrary';
import { fetchEntryDetails } from '../api/suggestions';
import { db, getCachedBookDetails, getCachedOmdbDetails, updateEntryFields, updateWishlistItemFields } from '../db';
import type { Entry, EntryDetails, LinkState, WishlistItem } from '../types';
import { normalizePosterUrl } from './format';
import { normalizeTitle } from './match';

export function isSampleItem(item: { id?: string; isSample?: boolean } | null | undefined): boolean {
  if (!item) return false;
  return item.isSample === true || (typeof item.id === 'string' && item.id.startsWith('sample-'));
}

export function isTrustedLink(item: { linkState?: LinkState } | null | undefined): boolean {
  if (!item) return false;
  return item.linkState === 'picked' || item.linkState === 'manual';
}

export function isUnresolvedItem(item: { linkState?: LinkState } | null | undefined): boolean {
  return item?.linkState === 'unresolved';
}

export function shouldHideItemArtwork(
  item: { id?: string; isSample?: boolean; linkState?: LinkState } | null | undefined
): boolean {
  if (!item) return false;
  return isSampleItem(item) || isUnresolvedItem(item);
}

export function hasLinkedMetadata(
  item: Pick<Entry | WishlistItem, 'source' | 'externalId' | 'imdbId' | 'olWorkKey'>
): boolean {
  return Boolean(
    (item.source && item.source !== 'manual') ||
      item.imdbId?.trim() ||
      item.olWorkKey?.trim() ||
      item.externalId?.trim()
  );
}

export function buildUnlinkedEntryPatch(): Partial<Entry> {
  return {
    source: 'manual',
    externalId: '',
    linkState: 'unresolved',
    metaTitle: undefined,
    needsRefresh: undefined,
    posterUrl: undefined,
    releaseYear: undefined,
    creator: undefined,
    runtimeMinutes: undefined,
    totalSeasons: undefined,
    totalEpisodes: undefined,
    pageCount: undefined,
    languages: undefined,
    imdbId: undefined,
    plot: undefined,
    director: undefined,
    writers: undefined,
    actors: undefined,
    genres: undefined,
    imdbRating: undefined,
    imdbVotes: undefined,
    description: undefined,
    publisher: undefined,
    isbn: undefined,
    coverId: undefined,
    coverEditionKey: undefined,
    subjects: undefined,
    olRating: undefined,
    olRatingCount: undefined,
    authors: undefined,
    olWorkKey: undefined,
  };
}

export function buildUnlinkedWishlistPatch(): Partial<WishlistItem> {
  return {
    source: 'manual',
    externalId: undefined,
    linkState: 'unresolved',
    metaTitle: undefined,
    posterUrl: undefined,
    releaseYear: undefined,
    creator: undefined,
    runtimeMinutes: undefined,
    totalSeasons: undefined,
    totalEpisodes: undefined,
    pageCount: undefined,
    languages: undefined,
    imdbId: undefined,
    plot: undefined,
    director: undefined,
    writers: undefined,
    actors: undefined,
    genres: undefined,
    imdbRating: undefined,
    imdbVotes: undefined,
    description: undefined,
    publisher: undefined,
    isbn: undefined,
    coverId: undefined,
    coverEditionKey: undefined,
    subjects: undefined,
    olRating: undefined,
    olRatingCount: undefined,
    authors: undefined,
    olWorkKey: undefined,
  };
}

export function buildManualLinkEntryPatch(
  entry: Entry,
  details: EntryDetails,
  fallbackTitle: string
): Partial<Entry> {
  const isBook = entry.type === 'book';
  const metaTitle = details.metaTitle ?? details.title ?? fallbackTitle;
  const externalId = isBook
    ? details.externalId || (details.olWorkKey ? `ol-${details.olWorkKey}` : '')
    : details.imdbId || details.externalId || '';

  return {
    source: isBook ? 'openlibrary' : 'omdb',
    externalId,
    linkState: 'manual',
    metaTitle,
    needsRefresh: undefined,
    posterUrl: normalizePosterUrl(details.posterUrl),
    releaseYear: details.releaseYear,
    creator: details.creator,
    languages: details.languages,
    watchedLanguage: entry.watchedLanguage || details.languages?.[0],
    runtimeMinutes: isBook ? undefined : details.runtimeMinutes,
    totalSeasons: entry.type === 'tv' ? details.totalSeasons ?? entry.totalSeasons : undefined,
    totalEpisodes: entry.type === 'tv' ? details.totalEpisodes : undefined,
    pageCount: isBook ? details.pageCount : undefined,
    imdbId: isBook ? undefined : details.imdbId,
    plot: isBook ? undefined : details.plot,
    director: isBook ? undefined : details.director,
    writers: isBook ? undefined : details.writers,
    actors: isBook ? undefined : details.actors,
    genres: isBook ? undefined : details.genres,
    imdbRating: isBook ? undefined : details.imdbRating,
    imdbVotes: isBook ? undefined : details.imdbVotes,
    description: isBook ? details.description : undefined,
    publisher: isBook ? details.publisher : undefined,
    isbn: isBook ? details.isbn : undefined,
    coverId: isBook ? details.coverId : undefined,
    coverEditionKey: isBook ? details.coverEditionKey : undefined,
    subjects: isBook ? details.subjects?.slice(0, 5) : undefined,
    olRating: isBook ? details.olRating : undefined,
    olRatingCount: isBook ? details.olRatingCount : undefined,
    authors: isBook ? details.authors : undefined,
    olWorkKey: isBook ? details.olWorkKey : undefined,
  };
}

export function buildManualLinkWishlistPatch(
  item: WishlistItem,
  details: EntryDetails,
  fallbackTitle: string
): Partial<WishlistItem> {
  const isBook = item.type === 'book';
  const metaTitle = details.metaTitle ?? details.title ?? fallbackTitle;
  const externalId = isBook
    ? details.externalId || (details.olWorkKey ? `ol-${details.olWorkKey}` : undefined)
    : details.imdbId || details.externalId || undefined;

  return {
    source: isBook ? 'openlibrary' : 'omdb',
    externalId,
    linkState: 'manual',
    metaTitle,
    posterUrl: normalizePosterUrl(details.posterUrl),
    releaseYear: details.releaseYear,
    creator: details.creator,
    languages: details.languages,
    runtimeMinutes: isBook ? undefined : details.runtimeMinutes,
    totalSeasons: item.type === 'tv' ? details.totalSeasons : undefined,
    totalEpisodes: item.type === 'tv' ? details.totalEpisodes : undefined,
    pageCount: isBook ? details.pageCount : undefined,
    imdbId: isBook ? undefined : details.imdbId,
    plot: isBook ? undefined : details.plot,
    director: isBook ? undefined : details.director,
    writers: isBook ? undefined : details.writers,
    actors: isBook ? undefined : details.actors,
    genres: isBook ? undefined : details.genres,
    imdbRating: isBook ? undefined : details.imdbRating,
    imdbVotes: isBook ? undefined : details.imdbVotes,
    description: isBook ? details.description : undefined,
    publisher: isBook ? details.publisher : undefined,
    isbn: isBook ? details.isbn : undefined,
    coverId: isBook ? details.coverId : undefined,
    coverEditionKey: isBook ? details.coverEditionKey : undefined,
    subjects: isBook ? details.subjects?.slice(0, 5) : undefined,
    olRating: isBook ? details.olRating : undefined,
    olRatingCount: isBook ? details.olRatingCount : undefined,
    authors: isBook ? details.authors : undefined,
    olWorkKey: isBook ? details.olWorkKey : undefined,
  };
}

export interface RecheckProgress {
  done: number;
  total: number;
  currentTitle?: string;
}

export interface RecheckSummary {
  checked: number;
  fixed: number;
  needsLinking: number;
  summaryText: string;
}

async function resolveRecordMetaTitle(
  item: Pick<Entry | WishlistItem, 'type' | 'metaTitle' | 'olWorkKey' | 'imdbId'>,
  signal?: AbortSignal
): Promise<{ title: string | null; usedNetwork: boolean }> {
  if (item.metaTitle?.trim()) {
    return { title: item.metaTitle.trim(), usedNetwork: false };
  }

  if (item.type === 'book' && item.olWorkKey?.trim()) {
    const cached = await getCachedBookDetails(item.olWorkKey);
    if (cached?.metaTitle?.trim() || cached?.title?.trim()) {
      return { title: (cached.metaTitle ?? cached.title ?? '').trim(), usedNetwork: false };
    }
    const fetchedTitle = await getOpenLibraryWorkTitle(item.olWorkKey, signal);
    return { title: fetchedTitle, usedNetwork: true };
  }

  if (item.type !== 'book' && item.imdbId?.trim()) {
    const cached = await getCachedOmdbDetails(item.imdbId);
    if (cached?.metaTitle?.trim() || cached?.title?.trim()) {
      return { title: (cached.metaTitle ?? cached.title ?? '').trim(), usedNetwork: false };
    }
    const fetched = await getOmdbDetailsByImdbId(item.imdbId, signal);
    return { title: fetched?.metaTitle ?? fetched?.title ?? null, usedNetwork: true };
  }

  return { title: null, usedNetwork: false };
}

function buildAutoEntryPatch(entry: Entry, details: EntryDetails): Partial<Entry> {
  const isBook = entry.type === 'book';
  const metaTitle = details.metaTitle ?? details.title;
  const patch: Partial<Entry> = {
    linkState: 'auto',
    metaTitle,
    needsRefresh: undefined,
    source: isBook ? 'openlibrary' : 'omdb',
    externalId: isBook
      ? details.externalId || (details.olWorkKey ? `ol-${details.olWorkKey}` : '')
      : details.imdbId || details.externalId || '',
  };

  if (details.posterUrl) patch.posterUrl = normalizePosterUrl(details.posterUrl);
  if (details.releaseYear) patch.releaseYear = details.releaseYear;
  if (details.creator) patch.creator = details.creator;
  if (details.languages?.length) {
    patch.languages = details.languages;
    if (!entry.watchedLanguage) patch.watchedLanguage = details.languages[0];
  }

  if (isBook) {
    if (details.pageCount) patch.pageCount = details.pageCount;
    if (details.description) patch.description = details.description;
    if (details.publisher) patch.publisher = details.publisher;
    if (details.isbn) patch.isbn = details.isbn;
    if (details.coverId) patch.coverId = details.coverId;
    if (details.coverEditionKey) patch.coverEditionKey = details.coverEditionKey;
    if (details.subjects?.length) patch.subjects = details.subjects.slice(0, 5);
    if (details.olRating) patch.olRating = details.olRating;
    if (details.olRatingCount) patch.olRatingCount = details.olRatingCount;
    if (details.authors?.length) patch.authors = details.authors;
    if (details.olWorkKey) patch.olWorkKey = details.olWorkKey;
  } else {
    if (details.runtimeMinutes) patch.runtimeMinutes = details.runtimeMinutes;
    if (entry.type === 'tv') {
      if (details.totalSeasons) patch.totalSeasons = details.totalSeasons;
      if (details.totalEpisodes) patch.totalEpisodes = details.totalEpisodes;
    }
    if (details.imdbId) patch.imdbId = details.imdbId;
    if (details.plot) patch.plot = details.plot;
    if (details.director) patch.director = details.director;
    if (details.writers?.length) patch.writers = details.writers;
    if (details.actors?.length) patch.actors = details.actors;
    if (details.genres?.length) patch.genres = details.genres;
    if (details.imdbRating) patch.imdbRating = details.imdbRating;
    if (details.imdbVotes) patch.imdbVotes = details.imdbVotes;
  }

  return patch;
}

function buildAutoWishlistPatch(item: WishlistItem, details: EntryDetails): Partial<WishlistItem> {
  const isBook = item.type === 'book';
  const metaTitle = details.metaTitle ?? details.title;
  const patch: Partial<WishlistItem> = {
    linkState: 'auto',
    metaTitle,
    source: isBook ? 'openlibrary' : 'omdb',
    externalId: isBook
      ? details.externalId || (details.olWorkKey ? `ol-${details.olWorkKey}` : undefined)
      : details.imdbId || details.externalId || undefined,
  };

  if (details.posterUrl) patch.posterUrl = normalizePosterUrl(details.posterUrl);
  if (details.releaseYear) patch.releaseYear = details.releaseYear;
  if (details.creator) patch.creator = details.creator;
  if (details.languages?.length) patch.languages = details.languages;

  if (isBook) {
    if (details.pageCount) patch.pageCount = details.pageCount;
    if (details.description) patch.description = details.description;
    if (details.publisher) patch.publisher = details.publisher;
    if (details.isbn) patch.isbn = details.isbn;
    if (details.coverId) patch.coverId = details.coverId;
    if (details.coverEditionKey) patch.coverEditionKey = details.coverEditionKey;
    if (details.subjects?.length) patch.subjects = details.subjects.slice(0, 5);
    if (details.olRating) patch.olRating = details.olRating;
    if (details.olRatingCount) patch.olRatingCount = details.olRatingCount;
    if (details.authors?.length) patch.authors = details.authors;
    if (details.olWorkKey) patch.olWorkKey = details.olWorkKey;
  } else {
    if (details.runtimeMinutes) patch.runtimeMinutes = details.runtimeMinutes;
    if (item.type === 'tv') {
      if (details.totalSeasons) patch.totalSeasons = details.totalSeasons;
      if (details.totalEpisodes) patch.totalEpisodes = details.totalEpisodes;
    }
    if (details.imdbId) patch.imdbId = details.imdbId;
    if (details.plot) patch.plot = details.plot;
    if (details.director) patch.director = details.director;
    if (details.writers?.length) patch.writers = details.writers;
    if (details.actors?.length) patch.actors = details.actors;
    if (details.genres?.length) patch.genres = details.genres;
    if (details.imdbRating) patch.imdbRating = details.imdbRating;
    if (details.imdbVotes) patch.imdbVotes = details.imdbVotes;
  }

  return patch;
}

/**
 * Re-checks linked details for entries and wishlist items with `linkState === 'auto'`,
 * linked records missing `linkState`, and sample entries.
 * Never touches trusted links ('picked' or 'manual').
 * Runs at most 1 network request per second.
 */
export async function recheckLinkedDetails(options?: {
  onProgress?: (progress: RecheckProgress) => void;
  signal?: AbortSignal;
}): Promise<RecheckSummary> {
  const [entries, wishlistItems] = await Promise.all([
    db.entries.toArray(),
    db.wishlist.toArray(),
  ]);

  type Target =
    | { kind: 'entry'; item: Entry }
    | { kind: 'wishlist'; item: WishlistItem };

  const shouldCheck = (item: Entry | WishlistItem): boolean => {
    if (isSampleItem(item)) return true;
    if (isTrustedLink(item)) return false;
    if (item.linkState === 'auto') return true;
    if (!item.linkState && hasLinkedMetadata(item)) return true;
    return false;
  };

  const targets: Target[] = [
    ...entries.filter(shouldCheck).map((item): Target => ({ kind: 'entry', item })),
    ...wishlistItems.filter(shouldCheck).map((item): Target => ({ kind: 'wishlist', item })),
  ];

  const total = targets.length;
  let checked = 0;
  let fixed = 0;
  let needsLinking = 0;
  let lastNetworkAt = 0;

  const waitRateLimit = async () => {
    const elapsed = Date.now() - lastNetworkAt;
    if (lastNetworkAt > 0 && elapsed < 1000) {
      await new Promise((resolve) => window.setTimeout(resolve, 1000 - elapsed));
    }
    lastNetworkAt = Date.now();
  };

  for (const target of targets) {
    if (options?.signal?.aborted) break;
    const item = target.item;
    checked += 1;
    options?.onProgress?.({ done: checked, total, currentTitle: item.title });

    // Sample entries never trigger network lookups; ensure they stay marked isSample and have no artwork URL
    if (isSampleItem(item)) {
      if (target.kind === 'entry') {
        const needsSampleFix = !item.isSample || Boolean(item.posterUrl) || Boolean(item.coverId) || Boolean(item.coverEditionKey);
        if (needsSampleFix) {
          await updateEntryFields(item.id, {
            isSample: true,
            posterUrl: undefined,
            coverId: undefined,
            coverEditionKey: undefined,
            linkState: 'none',
          });
          fixed += 1;
        }
      } else {
        const needsSampleFix = !item.isSample || Boolean(item.posterUrl) || Boolean(item.coverId) || Boolean(item.coverEditionKey);
        if (needsSampleFix) {
          await updateWishlistItemFields(item.id, {
            isSample: true,
            posterUrl: undefined,
            coverId: undefined,
            coverEditionKey: undefined,
            linkState: 'none',
          });
          fixed += 1;
        }
      }
      continue;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      continue;
    }

    try {
      const hasMissingMeta = !item.metaTitle?.trim();
      if (hasMissingMeta) {
        await waitRateLimit();
      }
      const { title: metaTitle } = await resolveRecordMetaTitle(item, options?.signal);
      if (options?.signal?.aborted) break;

      const normEntry = normalizeTitle(item.title);
      const normMeta = metaTitle ? normalizeTitle(metaTitle) : '';

      if (metaTitle && normMeta === normEntry) {
        // Confirmed match: persist metaTitle if missing
        if (!item.metaTitle?.trim()) {
          if (target.kind === 'entry') {
            await updateEntryFields(item.id, { metaTitle });
          } else {
            await updateWishlistItemFields(item.id, { metaTitle });
          }
        }
        continue;
      }

      // Mismatch or unverifiable: unlink metadata first while preserving all user fields
      if (target.kind === 'entry') {
        await updateEntryFields(item.id, buildUnlinkedEntryPatch());
      } else {
        await updateWishlistItemFields(item.id, buildUnlinkedWishlistPatch());
      }

      // Attempt strict resolver once (no author hint from the possibly-wrong record)
      await waitRateLimit();
      const resolved = await fetchEntryDetails(
        item.type,
        '',
        item.title,
        options?.signal,
        undefined
      );
      if (options?.signal?.aborted) break;

      if (resolved) {
        if (target.kind === 'entry') {
          await updateEntryFields(target.item.id, buildAutoEntryPatch(target.item, resolved));
        } else {
          await updateWishlistItemFields(
            target.item.id,
            buildAutoWishlistPatch(target.item, resolved)
          );
        }
        fixed += 1;
      } else {
        needsLinking += 1;
      }
    } catch {
      // Leave entry as-is on transient failure
    }
  }

  const summaryText = `Checked ${checked} ${checked === 1 ? 'entry' : 'entries'}: ${fixed} fixed, ${needsLinking} needs linking.`;
  return { checked, fixed, needsLinking, summaryText };
}
