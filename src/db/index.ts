import Dexie, { type Table } from 'dexie';
import type {
  BackupPayload,
  BookCoverCacheRecord,
  BookDetailsCacheRecord,
  Entry,
  EntryDetails,
  ImportSummary,
  OmdbCacheRecord,
  PosterCacheRecord,
  WishlistItem,
  YearNote,
} from '../types';
import {
  isSameTitle,
  normalizeImdbId as normalizeMatchImdbId,
  normalizeOlWorkKey,
  normalizeTitle,
  sortEntriesMostRecent,
  type MatchableTitle,
} from '../utils/match';

function extractImdbId(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (/^tt\d+$/i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('omdb-')) {
    const stripped = trimmed.slice('omdb-'.length).trim();
    if (/^tt\d+$/i.test(stripped)) return stripped;
  }
  return undefined;
}

function extractCoverIdFromUrl(url: unknown): number | undefined {
  if (typeof url !== 'string') return undefined;
  const match = /covers\.openlibrary\.org\/b\/id\/(\d+)/i.exec(url);
  if (!match) return undefined;
  const parsed = Number(match[1]);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function extractCoverEditionKeyFromUrl(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  const match = /covers\.openlibrary\.org\/b\/olid\/(OL\d+M)/i.exec(url);
  return match ? match[1] : undefined;
}

class MovieShelverDB extends Dexie {
  entries!: Table<Entry, string>;
  yearNotes!: Table<YearNote, number>;
  omdbCache!: Table<OmdbCacheRecord, string>;
  bookCoverCache!: Table<BookCoverCacheRecord, string>;
  bookDetailsCache!: Table<BookDetailsCacheRecord, string>;
  posterCache!: Table<PosterCacheRecord, string>;
  wishlist!: Table<WishlistItem, string>;

  constructor() {
    super('MovieShelverDB');

    this.version(1).stores({
      entries: 'id, type, consumedAt, rating, createdAt, title',
      yearNotes: 'year',
    });

    this.version(2)
      .stores({
        entries: 'id, type, consumedAt, rating, createdAt, title, externalId',
        yearNotes: 'year',
      })
      .upgrade(async (tx) => {
        await tx
          .table('entries')
          .toCollection()
          .modify((entry: Record<string, unknown>) => {
            if (typeof entry.externalId !== 'string') entry.externalId = '';
            if (typeof entry.remarks !== 'string') entry.remarks = '';
            if (typeof entry.rewatchable !== 'boolean') entry.rewatchable = false;
            if (entry.languages !== undefined && !Array.isArray(entry.languages)) {
              entry.languages = undefined;
            }
            if (entry.watchedSeasons !== undefined && !Array.isArray(entry.watchedSeasons)) {
              entry.watchedSeasons = undefined;
            }
          });
      });

    this.version(3)
      .stores({
        entries: 'id, type, consumedAt, rating, createdAt, title, externalId, imdbId, olWorkKey',
        yearNotes: 'year',
      })
      .upgrade(async (tx) => {
        await tx
          .table('entries')
          .toCollection()
          .modify((entry: Record<string, unknown>) => {
            if (typeof entry.watchedLanguage !== 'string') {
              if (Array.isArray(entry.languages) && typeof entry.languages[0] === 'string') {
                entry.watchedLanguage = entry.languages[0];
              } else {
                entry.watchedLanguage = undefined;
              }
            }
            if (entry.type === 'movie' && !entry.imdbId) {
              const id = extractImdbId(entry.externalId);
              if (id) entry.imdbId = id;
            }
            if (
              entry.type === 'book' &&
              !entry.olWorkKey &&
              typeof entry.externalId === 'string' &&
              entry.externalId.startsWith('ol-')
            ) {
              const key = entry.externalId.slice(3).replace(/^\/?works\//, '').trim();
              if (/^OL\d+W$/i.test(key)) entry.olWorkKey = key;
            }
            for (const arrayField of ['writers', 'actors', 'genres', 'subjects', 'authors']) {
              if (entry[arrayField] !== undefined && !Array.isArray(entry[arrayField])) {
                entry[arrayField] = undefined;
              }
            }
          });
      });

    // Version 4: OMDb becomes the sole movie/TV provider.
    // - Adds omdbCache table keyed by imdbId so details are never fetched twice.
    // - Migrates any legacy movie/TV entries to source 'omdb', preserving rating,
    //   remarks, date, watchedLanguage, rewatchable flag, and watchedSeasons.
    // - Keeps imdbId if known; otherwise clears externalId and sets needsRefresh = true.
    // - Flags any entry whose posterUrl references the removed poster CDN host.
    this.version(4)
      .stores({
        entries:
          'id, type, consumedAt, rating, createdAt, title, externalId, imdbId, olWorkKey, needsRefresh',
        yearNotes: 'year',
        omdbCache: 'imdbId, cachedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('entries')
          .toCollection()
          .modify((entry: Record<string, unknown>) => {
            const type = entry.type;
            const source = typeof entry.source === 'string' ? entry.source : 'manual';
            const posterUrl = typeof entry.posterUrl === 'string' ? entry.posterUrl : '';
            const hasOldPosterHost = posterUrl.toLowerCase().includes('image.tmdb.org');

            if (hasOldPosterHost) {
              entry.posterUrl = undefined;
            }

            if (type === 'book') {
              return;
            }

            const existingImdbId =
              extractImdbId(entry.imdbId) ?? extractImdbId(entry.externalId);

            if (source === 'omdb') {
              if (existingImdbId) {
                entry.imdbId = existingImdbId;
                entry.externalId = existingImdbId;
              }
              if (hasOldPosterHost) {
                entry.needsRefresh = true;
              }
              return;
            }

            // Convert legacy non-OMDb movie/TV sources (including previously cached records)
            if (source !== 'manual') {
              entry.source = 'omdb';
              if (existingImdbId) {
                entry.imdbId = existingImdbId;
                entry.externalId = existingImdbId;
                if (hasOldPosterHost) {
                  entry.needsRefresh = true;
                }
              } else {
                entry.externalId = '';
                entry.needsRefresh = true;
              }
            } else if (hasOldPosterHost) {
              entry.needsRefresh = true;
            }
          });
      });

    // Version 5: Store structured Open Library cover identifiers (coverId, coverEditionKey, isbn)
    // and add a persistent cache table for Open Library cover lookups so nothing is requested twice.
    this.version(5)
      .stores({
        entries:
          'id, type, consumedAt, rating, createdAt, title, externalId, imdbId, olWorkKey, needsRefresh',
        yearNotes: 'year',
        omdbCache: 'imdbId, cachedAt',
        bookCoverCache: 'cacheKey, cachedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('entries')
          .toCollection()
          .modify((entry: Record<string, unknown>) => {
            if (entry.type !== 'book') return;
            if (!entry.coverId) {
              const extractedId = extractCoverIdFromUrl(entry.posterUrl);
              if (extractedId) entry.coverId = extractedId;
            }
            if (!entry.coverEditionKey) {
              const extractedOlid = extractCoverEditionKeyFromUrl(entry.posterUrl);
              if (extractedOlid) entry.coverEditionKey = extractedOlid;
            }
            if (typeof entry.isbn === 'string') {
              const cleaned = entry.isbn.trim();
              entry.isbn = cleaned.length > 0 ? cleaned : undefined;
            }
          });
      });

    // Version 6: Add wishlist table without touching existing tables or data.
    this.version(6).stores({
      entries:
        'id, type, consumedAt, rating, createdAt, title, externalId, imdbId, olWorkKey, needsRefresh',
      yearNotes: 'year',
      omdbCache: 'imdbId, cachedAt',
      bookCoverCache: 'cacheKey, cachedAt',
      wishlist: 'id, type, priority, recordedAt, createdAt',
    });

    // Version 7: Add optional link indexes on wishlist and bookDetailsCache table.
    this.version(7).stores({
      entries:
        'id, type, consumedAt, rating, createdAt, title, externalId, imdbId, olWorkKey, needsRefresh',
      yearNotes: 'year',
      omdbCache: 'imdbId, cachedAt',
      bookCoverCache: 'cacheKey, cachedAt',
      bookDetailsCache: 'workKey, cachedAt',
      wishlist: 'id, type, priority, recordedAt, createdAt, imdbId, olWorkKey',
    });

    // Version 8: Add indexed normalized titleKey on entries and wishlist for fast duplicate matching.
    this.version(8)
      .stores({
        entries:
          'id, type, consumedAt, rating, createdAt, title, titleKey, externalId, imdbId, olWorkKey, needsRefresh',
        yearNotes: 'year',
        omdbCache: 'imdbId, cachedAt',
        bookCoverCache: 'cacheKey, cachedAt',
        bookDetailsCache: 'workKey, cachedAt',
        wishlist: 'id, type, priority, recordedAt, createdAt, titleKey, imdbId, olWorkKey',
      })
      .upgrade(async (tx) => {
        await tx
          .table('entries')
          .toCollection()
          .modify((entry: Record<string, unknown>) => {
            entry.titleKey = normalizeTitle(typeof entry.title === 'string' ? entry.title : '');
          });
        await tx
          .table('wishlist')
          .toCollection()
          .modify((item: Record<string, unknown>) => {
            item.titleKey = normalizeTitle(typeof item.title === 'string' ? item.title : '');
          });
      });

    // Version 9: Add linkState trust level ('picked' | 'manual' | 'auto' | 'unresolved' | 'none'),
    // metaTitle, and isSample flag so automatic lookups never corrupt trusted or sample entries.
    this.version(9)
      .stores({
        entries:
          'id, type, consumedAt, rating, createdAt, title, titleKey, externalId, imdbId, olWorkKey, needsRefresh, linkState',
        yearNotes: 'year',
        omdbCache: 'imdbId, cachedAt',
        bookCoverCache: 'cacheKey, cachedAt',
        bookDetailsCache: 'workKey, cachedAt',
        wishlist:
          'id, type, priority, recordedAt, createdAt, titleKey, imdbId, olWorkKey, linkState',
      })
      .upgrade(async (tx) => {
        const hasLinkedId = (record: Record<string, unknown>): boolean => {
          const ext = typeof record.externalId === 'string' ? record.externalId.trim() : '';
          const imdb = typeof record.imdbId === 'string' ? record.imdbId.trim() : '';
          const ol = typeof record.olWorkKey === 'string' ? record.olWorkKey.trim() : '';
          return Boolean(ext || imdb || ol);
        };

        await tx
          .table('entries')
          .toCollection()
          .modify((entry: Record<string, unknown>) => {
            const id = typeof entry.id === 'string' ? entry.id : '';
            if (id.startsWith('sample-')) {
              entry.isSample = true;
            }
            if (typeof entry.linkState !== 'string') {
              entry.linkState = hasLinkedId(entry) ? 'picked' : 'none';
            }
          });

        await tx
          .table('wishlist')
          .toCollection()
          .modify((item: Record<string, unknown>) => {
            const id = typeof item.id === 'string' ? item.id : '';
            if (id.startsWith('sample-')) {
              item.isSample = true;
            }
            if (typeof item.linkState !== 'string') {
              item.linkState = hasLinkedId(item) ? 'picked' : 'none';
            }
          });
      });

    // Version 10: Add local posterCache table storing resized image blobs for offline display.
    // Existing tables and data are completely untouched.
    this.version(10).stores({
      entries:
        'id, type, consumedAt, rating, createdAt, title, titleKey, externalId, imdbId, olWorkKey, needsRefresh, linkState',
      yearNotes: 'year',
      omdbCache: 'imdbId, cachedAt',
      bookCoverCache: 'cacheKey, cachedAt',
      bookDetailsCache: 'workKey, cachedAt',
      posterCache: 'key, sourceUrl, savedAt',
      wishlist:
        'id, type, priority, recordedAt, createdAt, titleKey, imdbId, olWorkKey, linkState',
    });
  }
}

export const db = new MovieShelverDB();

export async function saveEntry(entry: Entry): Promise<void> {
  await db.entries.put({
    ...entry,
    titleKey: normalizeTitle(entry.title),
  });
}

export async function updateEntryFields(
  id: string,
  patch: Partial<Entry>
): Promise<void> {
  const nextPatch: Partial<Entry> = {
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  if (typeof patch.title === 'string') {
    nextPatch.titleKey = normalizeTitle(patch.title);
  }
  await db.entries.update(id, nextPatch);
}

export async function deleteEntry(id: string): Promise<void> {
  await db.entries.delete(id);
  try {
    await db.posterCache.delete(`entry:${id}`);
  } catch {
    // Non-fatal
  }
}

export async function saveYearNote(year: number, text: string): Promise<void> {
  const trimmed = text.trim();
  if (!trimmed) {
    await db.yearNotes.delete(year);
    return;
  }
  await db.yearNotes.put({ year, text: trimmed });
}

export async function getCachedOmdbDetails(imdbId: string): Promise<EntryDetails | null> {
  const clean = imdbId.trim();
  if (!clean) return null;
  try {
    const record = await db.omdbCache.get(clean);
    return record?.data ?? null;
  } catch {
    return null;
  }
}

export async function setCachedOmdbDetails(
  imdbId: string,
  data: EntryDetails
): Promise<void> {
  const clean = imdbId.trim();
  if (!clean) return;
  try {
    await db.omdbCache.put({
      imdbId: clean,
      data,
      cachedAt: new Date().toISOString(),
    });
  } catch {
    // Cache write failure should never break app flow
  }
}

export async function getCachedBookCoverLookup(
  cacheKey: string
): Promise<BookCoverCacheRecord | null> {
  const clean = cacheKey.trim().toLowerCase();
  if (!clean) return null;
  try {
    return (await db.bookCoverCache.get(clean)) ?? null;
  } catch {
    return null;
  }
}

export async function setCachedBookCoverLookup(
  record: Omit<BookCoverCacheRecord, 'cachedAt'>
): Promise<void> {
  const clean = record.cacheKey.trim().toLowerCase();
  if (!clean) return;
  try {
    await db.bookCoverCache.put({
      ...record,
      cacheKey: clean,
      cachedAt: new Date().toISOString(),
    });
  } catch {
    // Cache write failure should never break app flow
  }
}

export async function getCachedBookDetails(workKey: string): Promise<EntryDetails | null> {
  const clean = workKey.trim().replace(/^ol-/i, '').replace(/^\/?works\//i, '').toLowerCase();
  if (!clean) return null;
  try {
    const record = await db.bookDetailsCache.get(clean);
    return record?.data ?? null;
  } catch {
    return null;
  }
}

export async function setCachedBookDetails(
  workKey: string,
  data: EntryDetails
): Promise<void> {
  const clean = workKey.trim().replace(/^ol-/i, '').replace(/^\/?works\//i, '').toLowerCase();
  if (!clean) return;
  try {
    await db.bookDetailsCache.put({
      workKey: clean,
      data,
      cachedAt: new Date().toISOString(),
    });
  } catch {
    // Cache write failure should never break app flow
  }
}

export async function getMostRecentBookEntry(): Promise<Entry | null> {
  try {
    const books = await db.entries.where('type').equals('book').toArray();
    if (books.length === 0) return null;
    books.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
    return books[0] ?? null;
  } catch {
    return null;
  }
}

export async function saveWishlistItem(item: WishlistItem): Promise<void> {
  await db.wishlist.put({
    ...item,
    titleKey: normalizeTitle(item.title),
  });
}

export async function updateWishlistItemFields(
  id: string,
  patch: Partial<WishlistItem>
): Promise<void> {
  const nextPatch: Partial<WishlistItem> = {
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  if (typeof patch.title === 'string') {
    nextPatch.titleKey = normalizeTitle(patch.title);
  }
  await db.wishlist.update(id, nextPatch);
}

export async function deleteWishlistItem(id: string): Promise<void> {
  await db.wishlist.delete(id);
  try {
    await db.posterCache.delete(`wishlist:${id}`);
  } catch {
    // Non-fatal
  }
}

export async function getPosterCacheRecord(key: string): Promise<PosterCacheRecord | null> {
  if (!key) return null;
  try {
    return (await db.posterCache.get(key)) ?? null;
  } catch {
    return null;
  }
}

export async function getPosterCacheBySourceUrl(
  sourceUrl: string
): Promise<PosterCacheRecord | null> {
  const clean = sourceUrl.trim();
  if (!clean) return null;
  try {
    return (await db.posterCache.where('sourceUrl').equals(clean).first()) ?? null;
  } catch {
    return null;
  }
}

export async function putPosterCacheRecord(record: PosterCacheRecord): Promise<void> {
  if (!record.key || !record.blob) return;
  try {
    await db.posterCache.put(record);
  } catch {
    // Quota or storage failure should never break app flow
  }
}

/**
 * Queries recorded entries by indexed titleKey and imdbId/olWorkKey (no full table scan),
 * returning verified matches sorted most recent first.
 */
export async function findMatchingEntriesInDb(
  candidate: MatchableTitle,
  excludeId?: string
): Promise<Entry[]> {
  const key = candidate.titleKey || normalizeTitle(candidate.title);
  const imdbId =
    candidate.type !== 'book' ? normalizeMatchImdbId(candidate.imdbId) : undefined;
  const olWorkKey =
    candidate.type === 'book' ? normalizeOlWorkKey(candidate.olWorkKey) : undefined;

  if (!key && !imdbId && !olWorkKey) return [];

  const buckets: Entry[][] = [];
  if (key) {
    buckets.push(await db.entries.where('titleKey').equals(key).toArray());
  }
  if (imdbId) {
    buckets.push(await db.entries.where('imdbId').equalsIgnoreCase(imdbId).toArray());
  }
  if (olWorkKey) {
    buckets.push(await db.entries.where('olWorkKey').equalsIgnoreCase(olWorkKey).toArray());
  }

  const seen = new Map<string, Entry>();
  for (const list of buckets) {
    for (const entry of list) {
      if (entry.id === excludeId || seen.has(entry.id)) continue;
      if (isSameTitle(candidate, entry)) {
        seen.set(entry.id, entry);
      }
    }
  }

  if (seen.size === 0) return [];
  return sortEntriesMostRecent(Array.from(seen.values()));
}

export async function saveEntryAndRemoveWishlistItems(
  entry: Entry,
  wishlistIds: string[]
): Promise<void> {
  const uniqueIds = Array.from(new Set(wishlistIds.map((id) => id.trim()).filter(Boolean)));
  await db.transaction('rw', db.entries, db.wishlist, async () => {
    await db.entries.put({
      ...entry,
      titleKey: normalizeTitle(entry.title),
    });
    if (uniqueIds.length > 0) {
      await db.wishlist.bulkDelete(uniqueIds);
    }
  });
}

export async function saveEntryAndRemoveWishlistItem(
  entry: Entry,
  wishlistId: string
): Promise<void> {
  await saveEntryAndRemoveWishlistItems(entry, [wishlistId]);
}

export async function exportAllData(): Promise<BackupPayload> {
  const [entries, yearNotes, wishlist] = await Promise.all([
    db.entries.toArray(),
    db.yearNotes.toArray(),
    db.wishlist.toArray(),
  ]);

  return {
    app: 'MovieShelver',
    version: 9,
    exportedAt: new Date().toISOString(),
    entries,
    yearNotes,
    wishlist,
  };
}

export async function importBackupData(payload: BackupPayload): Promise<ImportSummary> {
  let entriesAdded = 0;
  let entriesSkipped = 0;
  let notesImported = 0;
  let wishlistAdded = 0;
  let wishlistSkipped = 0;

  await db.transaction('rw', db.entries, db.yearNotes, db.wishlist, async () => {
    const existingIds = new Set<string>(await db.entries.toCollection().primaryKeys());

    const toAdd: Entry[] = [];
    for (const entry of payload.entries) {
      if (existingIds.has(entry.id)) {
        entriesSkipped += 1;
        continue;
      }
      existingIds.add(entry.id);
      toAdd.push(entry);
      entriesAdded += 1;
    }

    if (toAdd.length > 0) {
      await db.entries.bulkAdd(toAdd);
    }

    const existingNoteYears = new Set<number>(await db.yearNotes.toCollection().primaryKeys());
    const notesToAdd: YearNote[] = [];
    for (const note of payload.yearNotes) {
      if (existingNoteYears.has(note.year)) {
        continue;
      }
      const trimmed = note.text.trim();
      if (!trimmed) continue;
      existingNoteYears.add(note.year);
      notesToAdd.push({ year: note.year, text: trimmed });
      notesImported += 1;
    }

    if (notesToAdd.length > 0) {
      await db.yearNotes.bulkAdd(notesToAdd);
    }

    const incomingWishlist = payload.wishlist ?? [];
    if (incomingWishlist.length > 0) {
      const existingWishlistIds = new Set<string>(
        await db.wishlist.toCollection().primaryKeys()
      );
      const wishlistToAdd: WishlistItem[] = [];
      for (const item of incomingWishlist) {
        if (existingWishlistIds.has(item.id)) {
          wishlistSkipped += 1;
          continue;
        }
        existingWishlistIds.add(item.id);
        wishlistToAdd.push(item);
        wishlistAdded += 1;
      }
      if (wishlistToAdd.length > 0) {
        await db.wishlist.bulkAdd(wishlistToAdd);
      }
    }
  });

  return { entriesAdded, entriesSkipped, notesImported, wishlistAdded, wishlistSkipped };
}

export async function clearAllData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.entries,
      db.yearNotes,
      db.omdbCache,
      db.bookCoverCache,
      db.bookDetailsCache,
      db.posterCache,
      db.wishlist,
    ],
    async () => {
      await db.entries.clear();
      await db.yearNotes.clear();
      await db.omdbCache.clear();
      await db.bookCoverCache.clear();
      await db.bookDetailsCache.clear();
      await db.posterCache.clear();
      await db.wishlist.clear();
    }
  );
}

export async function addSampleEntries(entries: Entry[]): Promise<number> {
  let added = 0;
  await db.transaction('rw', db.entries, async () => {
    const existingIds = new Set<string>(await db.entries.toCollection().primaryKeys());
    const fresh = entries
      .filter((item) => !existingIds.has(item.id))
      .map((item) => ({ ...item, titleKey: normalizeTitle(item.title) }));
    if (fresh.length > 0) {
      await db.entries.bulkAdd(fresh);
      added = fresh.length;
    }
  });
  return added;
}

export async function addSampleWishlistItems(items: WishlistItem[]): Promise<number> {
  let added = 0;
  await db.transaction('rw', db.wishlist, async () => {
    const existingIds = new Set<string>(await db.wishlist.toCollection().primaryKeys());
    const fresh = items
      .filter((item) => !existingIds.has(item.id))
      .map((item) => ({ ...item, titleKey: normalizeTitle(item.title) }));
    if (fresh.length > 0) {
      await db.wishlist.bulkAdd(fresh);
      added = fresh.length;
    }
  });
  return added;
}
