import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { getOmdbDetailsByImdbId } from './api/providers/omdb';
import {
  lookupOpenLibraryBookCover,
  lookupOpenLibraryPageCount,
} from './api/providers/openlibrary';
import { fetchEntryDetails } from './api/suggestions';
import { CONFIG } from './config';
import {
  addSampleEntries,
  addSampleWishlistItems,
  clearAllData,
  db,
  deleteEntry,
  deleteWishlistItem,
  exportAllData,
  getCachedBookDetails,
  getCachedOmdbDetails,
  getPosterCacheRecord,
  importBackupData,
  saveEntry,
  saveEntryAndRemoveWishlistItems,
  saveWishlistItem,
  saveYearNote,
  updateEntryFields,
  updateWishlistItemFields,
} from './db';
import { buildSampleEntries, buildSampleWishlistItems } from './data/sampleData';
import { useBackButton } from './hooks/useBackButton';
import { useImageVisibility } from './hooks/useImageVisibility';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useShowWishlistCount } from './hooks/useShowWishlistCount';
import { useSimulatedDate } from './hooks/useSimulatedDate';
import { useTheme } from './hooks/useTheme';
import type {
  Entry,
  EntryDetails,
  EntryType,
  SortOption,
  Suggestion,
  TabKey,
  WishlistItem,
} from './types';
import { exportBackupFile, parseBackupFile } from './utils/backup';
import { getEntryYear } from './utils/date';
import { isLegacyBlockedPosterUrl } from './utils/format';
import {
  buildEntryPatchFromSuggestion,
  buildUnlinkedEntryPatch,
  buildUnlinkedWishlistPatch,
  buildWishlistPatchFromSuggestion,
  isSampleItem,
  isTrustedLink,
  recheckLinkedDetails,
  type LinkRecheckProgress,
  type LinkRecheckResult,
} from './utils/linkState';
import {
  buildEntryMatchIndex,
  findMatchesInIndex,
  findSameYearDuplicate,
  isWishlistItemLinked,
  mergeEmptyEntryFields,
  mergeWatchedSeasons,
} from './utils/match';
import {
  cacheItemPoster,
  getEntryPosterCacheKey,
  getItemPosterCandidates,
  getWishlistPosterCacheKey,
} from './utils/posterCache';
import { getTypeLabel } from './utils/summary';
import { AlreadyOnShelfDialog } from './components/AlreadyOnShelfDialog';
import { BottomNav } from './components/BottomNav';
import { ConfirmDialog } from './components/ConfirmDialog';
import { EntryDetailSheet } from './components/EntryDetailSheet';
import { FeedbackSheet, type FeedbackMode } from './components/FeedbackSheet';
import { LinkTitleSheet } from './components/LinkTitleSheet';
import { MediaDetailPage } from './components/MediaDetailPage';
import { Toast, type ToastState } from './components/Toast';
import { WishlistDetailView } from './components/WishlistDetailView';
import { WishlistFormPage } from './components/WishlistFormPage';
import { PosterCheckPage } from './pages/PosterCheckPage';
import { RecordPage, type DuplicateFormChanges } from './pages/RecordPage';
import { SettingsPage, type PosterFixProgress } from './pages/SettingsPage';
import { ShareCardPage } from './pages/ShareCardPage';
import { ThisYearPage } from './pages/ThisYearPage';
import { TimelinePage } from './pages/TimelinePage';
import { WishlistPage } from './pages/WishlistPage';
import { YearDetailPage } from './pages/YearDetailPage';

interface YearCategorySelection {
  year: number;
  type: EntryType;
}

function buildEntryPatchFromDetails(entry: Entry, details: EntryDetails): Partial<Entry> {
  const patch: Partial<Entry> = {};
  if (details.posterUrl) patch.posterUrl = details.posterUrl;
  if (details.releaseYear) patch.releaseYear = details.releaseYear;
  if (details.creator && !entry.creator) patch.creator = details.creator;
  if (details.metaTitle ?? details.title) patch.metaTitle = details.metaTitle ?? details.title;
  if (details.languages && details.languages.length > 0) {
    patch.languages = details.languages;
    if (!entry.watchedLanguage) patch.watchedLanguage = details.languages[0];
  }

  if (entry.type === 'book') {
    if (details.pageCount) patch.pageCount = details.pageCount;
    if (details.description) patch.description = details.description;
    if (details.publisher) patch.publisher = details.publisher;
    if (details.isbn) patch.isbn = details.isbn;
    if (details.coverId) patch.coverId = details.coverId;
    if (details.coverEditionKey) patch.coverEditionKey = details.coverEditionKey;
    if (details.subjects && details.subjects.length > 0) {
      patch.subjects = details.subjects.slice(0, 5);
    }
    if (details.olRating) patch.olRating = details.olRating;
    if (details.olRatingCount) patch.olRatingCount = details.olRatingCount;
    if (details.authors && details.authors.length > 0) patch.authors = details.authors;
    if (details.olWorkKey) patch.olWorkKey = details.olWorkKey;
  } else {
    if (details.runtimeMinutes) patch.runtimeMinutes = details.runtimeMinutes;
    if (entry.type === 'tv') {
      if (details.totalSeasons) patch.totalSeasons = details.totalSeasons;
      if (details.totalEpisodes) patch.totalEpisodes = details.totalEpisodes;
    }
    if (details.imdbId) {
      patch.imdbId = details.imdbId;
      patch.externalId = details.imdbId;
      patch.source = 'omdb';
    }
    if (details.plot) patch.plot = details.plot;
    if (details.director) patch.director = details.director;
    if (details.writers && details.writers.length > 0) patch.writers = details.writers;
    if (details.actors && details.actors.length > 0) patch.actors = details.actors;
    if (details.genres && details.genres.length > 0) patch.genres = details.genres;
    if (details.imdbRating) patch.imdbRating = details.imdbRating;
    if (details.imdbVotes) patch.imdbVotes = details.imdbVotes;
    if (entry.needsRefresh) {
      patch.needsRefresh = undefined;
    }
  }

  return patch;
}

function buildWishlistPatchFromDetails(
  item: WishlistItem,
  details: EntryDetails
): Partial<WishlistItem> {
  const patch: Partial<WishlistItem> = {};
  if (details.posterUrl) patch.posterUrl = details.posterUrl;
  if (details.releaseYear) patch.releaseYear = details.releaseYear;
  if (details.creator && !item.creator) patch.creator = details.creator;
  if (details.metaTitle ?? details.title) patch.metaTitle = details.metaTitle ?? details.title;
  if (details.languages && details.languages.length > 0) patch.languages = details.languages;

  if (item.type === 'book') {
    if (details.pageCount) patch.pageCount = details.pageCount;
    if (details.description) patch.description = details.description;
    if (details.publisher) patch.publisher = details.publisher;
    if (details.isbn) patch.isbn = details.isbn;
    if (details.coverId) patch.coverId = details.coverId;
    if (details.coverEditionKey) patch.coverEditionKey = details.coverEditionKey;
    if (details.subjects && details.subjects.length > 0) {
      patch.subjects = details.subjects.slice(0, 5);
    }
    if (details.olRating) patch.olRating = details.olRating;
    if (details.olRatingCount) patch.olRatingCount = details.olRatingCount;
    if (details.authors && details.authors.length > 0) patch.authors = details.authors;
    if (details.olWorkKey) patch.olWorkKey = details.olWorkKey;
  } else {
    if (details.runtimeMinutes) patch.runtimeMinutes = details.runtimeMinutes;
    if (item.type === 'tv') {
      if (details.totalSeasons) patch.totalSeasons = details.totalSeasons;
      if (details.totalEpisodes) patch.totalEpisodes = details.totalEpisodes;
    }
    if (details.imdbId) {
      patch.imdbId = details.imdbId;
      patch.externalId = details.imdbId;
      patch.source = 'omdb';
    }
    if (details.plot) patch.plot = details.plot;
    if (details.director) patch.director = details.director;
    if (details.writers && details.writers.length > 0) patch.writers = details.writers;
    if (details.actors && details.actors.length > 0) patch.actors = details.actors;
    if (details.genres && details.genres.length > 0) patch.genres = details.genres;
    if (details.imdbRating) patch.imdbRating = details.imdbRating;
    if (details.imdbVotes) patch.imdbVotes = details.imdbVotes;
  }

  return patch;
}

export default function App() {
  const { theme, setTheme, isDark } = useTheme();
  const { imageVisibility, setTypeImageVisible, replaceImageVisibility } = useImageVisibility();
  const { showWishlistCount, setShowWishlistCount, replaceShowWishlistCount } =
    useShowWishlistCount();
  const {
    todayISO,
    currentYear,
    simulatedDate,
    isSimulated,
    setSimulatedDate,
  } = useSimulatedDate();
  const isOnline = useOnlineStatus();

  const [activeTab, setActiveTab] = useState<TabKey>('current');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [posterCheckOpen, setPosterCheckOpen] = useState(false);
  const [cacheFillTrigger, setCacheFillTrigger] = useState(0);
  const [feedbackMode, setFeedbackMode] = useState<FeedbackMode | null>(null);
  const [searchQueries, setSearchQueries] = useState<Record<TabKey, string>>({
    timeline: '',
    current: '',
    wishlist: '',
  });
  const [selectedType, setSelectedType] = useState<EntryType>('movie');
  const [homeSort, setHomeSort] = useState<SortOption>('recent');
  const [yearDetailSort, setYearDetailSort] = useState<SortOption>('rating');
  const [timelineDetail, setTimelineDetail] = useState<YearCategorySelection | null>(null);

  // Sheet & full-screen Record / Wishlist / Share card state
  const [detailEntryId, setDetailEntryId] = useState<string | null>(null);
  const [shareCardEntryId, setShareCardEntryId] = useState<string | null>(null);
  const [recordOpen, setRecordOpen] = useState(false);
  const [recordSessionKey, setRecordSessionKey] = useState(0);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);
  const [recordWishlistPrefill, setRecordWishlistPrefill] = useState<WishlistItem | null>(null);
  const [removeMatchingWishlistOnEdit, setRemoveMatchingWishlistOnEdit] = useState(false);
  const [wishlistDetailId, setWishlistDetailId] = useState<string | null>(null);
  const [wishlistFormOpen, setWishlistFormOpen] = useState(false);
  const [editingWishlistItem, setEditingWishlistItem] = useState<WishlistItem | null>(null);
  const [wishlistFocusPicker, setWishlistFocusPicker] = useState(false);
  const [wishlistDuplicateModal, setWishlistDuplicateModal] = useState<{
    item: WishlistItem;
    existing: Entry;
  } | null>(null);
  const [confirmRemoveWishlistDup, setConfirmRemoveWishlistDup] = useState<WishlistItem | null>(
    null
  );
  const [linkTarget, setLinkTarget] = useState<
    | { kind: 'entry'; item: Entry }
    | { kind: 'wishlist'; item: WishlistItem }
    | null
  >(null);

  // Toast state
  const [toastState, setToastState] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const recordCloseGuardRef = useRef<() => void>(() => setRecordOpen(false));
  const wishlistCloseGuardRef = useRef<() => void>(() => setWishlistFormOpen(false));
  const wishlistDetailCloseGuardRef = useRef<() => void>(() => setWishlistDetailId(null));
  const mediaDetailCloseGuardRef = useRef<() => void>(() => setDetailEntryId(null));
  const settingsCloseGuardRef = useRef<() => void>(() => setSettingsOpen(false));
  const posterCheckCloseGuardRef = useRef<() => void>(() => setPosterCheckOpen(false));
  const shareCardCloseGuardRef = useRef<() => void>(() => setShareCardEntryId(null));
  const searchClearRefs = useRef<Record<TabKey, () => void>>({
    timeline: () => {},
    current: () => {},
    wishlist: () => {},
  });
  const bgAttemptedRef = useRef<Set<string>>(new Set());
  const metaBackfillAttemptedRef = useRef<Set<string>>(new Set());
  const wishlistBackfillAttemptedRef = useRef<Set<string>>(new Set());
  const posterCacheAttemptedRef = useRef<Set<string>>(new Set());
  const linkRepairStartedRef = useRef(false);

  // Hide Capacitor splash screen once React has mounted
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      void SplashScreen.hide().catch(() => {});
    }
  }, []);

  // Reactive IndexedDB queries (undefined while initial load is in flight)
  const rawEntries = useLiveQuery(() => db.entries.toArray());
  const entries = useMemo(() => rawEntries ?? ([] as Entry[]), [rawEntries]);
  const entriesLoaded = rawEntries !== undefined;
  const yearNotes = useLiveQuery(() => db.yearNotes.toArray(), [], []);
  const rawWishlistItems = useLiveQuery(() => db.wishlist.toArray());
  const wishlistItems = useMemo(() => rawWishlistItems ?? ([] as WishlistItem[]), [rawWishlistItems]);
  const wishlistLoaded = rawWishlistItems !== undefined;
  const wishlistCount = useLiveQuery(() => db.wishlist.count());

  const showToastObj = useCallback((next: ToastState) => {
    setToastState(next);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    const duration = next.actionLabel ? 5000 : 2800;
    toastTimerRef.current = window.setTimeout(() => {
      setToastState(null);
      toastTimerRef.current = null;
    }, duration);
  }, []);

  const showToast = useCallback(
    (message: string) => {
      showToastObj({ message });
    },
    [showToastObj]
  );

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastState(null);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // One-time silent startup repair to verify sample entries and legacy auto-linked metadata
  useEffect(() => {
    if (!entriesLoaded || !wishlistLoaded) return;
    if (linkRepairStartedRef.current) return;
    try {
      if (localStorage.getItem(CONFIG.LINK_REPAIR_VERSION_KEY)) return;
    } catch {
      return;
    }

    linkRepairStartedRef.current = true;
    let cancelled = false;
    void recheckLinkedDetails({ isCancelled: () => cancelled })
      .then(() => {
        if (cancelled) return;
        try {
          localStorage.setItem(CONFIG.LINK_REPAIR_VERSION_KEY, 'done');
        } catch {
          // Ignore storage quota errors
        }
      })
      .catch(() => {
        // Leave flag unset so next startup can retry
      });

    return () => {
      cancelled = true;
    };
  }, [entriesLoaded, wishlistLoaded]);

  // Quietly resolve migrated entries marked needsRefresh or with legacy blocked poster URLs
  useEffect(() => {
    if (!CONFIG.OMDB_API_KEY) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const pending = entries.filter((entry) => {
      if (entry.type === 'book') return false;
      if (isSampleItem(entry) || entry.linkState === 'unresolved') return false;
      if (isTrustedLink(entry) && !entry.imdbId) return false;
      return (
        !bgAttemptedRef.current.has(entry.id) &&
        (entry.needsRefresh === true || isLegacyBlockedPosterUrl(entry.posterUrl))
      );
    });
    if (pending.length === 0) return;

    for (const item of pending) {
      bgAttemptedRef.current.add(item.id);
    }

    let cancelled = false;
    const queue = [...pending];
    const workerCount = Math.min(CONFIG.BACKGROUND_REFRESH_CONCURRENCY, queue.length);

    const runWorker = async () => {
      while (!cancelled && queue.length > 0) {
        const target = queue.shift();
        if (!target) break;
        const hadExactId = Boolean(target.imdbId);
        try {
          const details = await fetchEntryDetails(
            target.type,
            target.externalId,
            target.title,
            undefined,
            target.releaseYear,
            { imdbId: target.imdbId }
          );
          if (cancelled) return;
          if (details) {
            const patch = buildEntryPatchFromDetails(target, details);
            patch.needsRefresh = undefined;
            if (!hadExactId && !isTrustedLink(target)) {
              patch.linkState = 'auto';
            }
            await updateEntryFields(target.id, patch);
            void cacheItemPoster({ ...target, ...patch }, 'entry', { imageVisibility });
          } else {
            // Never clear posterUrl or unlink entries that have an imdbId
            const patch: Partial<Entry> = { needsRefresh: undefined };
            if (!hadExactId && !isTrustedLink(target)) {
              patch.linkState = 'unresolved';
            }
            await updateEntryFields(target.id, patch);
          }
        } catch {
          // Silently skip; user can still refresh manually later
        }
      }
    };

    for (let i = 0; i < workerCount; i += 1) {
      void runWorker();
    }

    return () => {
      cancelled = true;
    };
  }, [entries, isOnline]);

  // Quietly backfill missing movie runtimeMinutes (via cached OMDb) and book pageCount
  // (via Open Library) at most 1 request per second, skipping entries that failed this session.
  useEffect(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const pending = entries.filter((entry) => {
      if (isSampleItem(entry) || entry.linkState === 'unresolved') return false;
      if (metaBackfillAttemptedRef.current.has(entry.id)) return false;
      if (entry.type === 'movie') {
        return (
          (!entry.runtimeMinutes || entry.runtimeMinutes <= 0) &&
          Boolean(entry.imdbId?.trim()) &&
          Boolean(CONFIG.OMDB_API_KEY)
        );
      }
      if (entry.type === 'book') {
        return (
          (!entry.pageCount || entry.pageCount <= 0) &&
          Boolean(entry.olWorkKey?.trim())
        );
      }
      return false;
    });

    if (pending.length === 0) return;

    for (const item of pending) {
      metaBackfillAttemptedRef.current.add(item.id);
    }

    let cancelled = false;
    const queue = [...pending];

    const runBackfill = async () => {
      let lastNetworkAt = 0;

      while (!cancelled && queue.length > 0) {
        const target = queue.shift();
        if (!target) break;

        try {
          if (target.type === 'movie' && target.imdbId) {
            const cached = await getCachedOmdbDetails(target.imdbId);
            if (cancelled) return;
            if (cached?.runtimeMinutes && cached.runtimeMinutes > 0) {
              await updateEntryFields(target.id, { runtimeMinutes: cached.runtimeMinutes });
              continue;
            }
            if (cached) {
              // Already cached without runtime; do not re-fetch
              continue;
            }

            const elapsed = Date.now() - lastNetworkAt;
            if (lastNetworkAt > 0 && elapsed < 1000) {
              await new Promise((resolve) => window.setTimeout(resolve, 1000 - elapsed));
            }
            if (cancelled) return;

            lastNetworkAt = Date.now();
            const details = await getOmdbDetailsByImdbId(target.imdbId);
            if (cancelled) return;
            if (details?.runtimeMinutes && details.runtimeMinutes > 0) {
              await updateEntryFields(target.id, { runtimeMinutes: details.runtimeMinutes });
            }
          } else if (target.type === 'book' && target.olWorkKey) {
            const elapsed = Date.now() - lastNetworkAt;
            if (lastNetworkAt > 0 && elapsed < 1000) {
              await new Promise((resolve) => window.setTimeout(resolve, 1000 - elapsed));
            }
            if (cancelled) return;

            lastNetworkAt = Date.now();
            const pageCount = await lookupOpenLibraryPageCount(target.olWorkKey);
            if (cancelled) return;
            if (pageCount && pageCount > 0) {
              await updateEntryFields(target.id, { pageCount });
            }
          }
        } catch {
          // Skip for the rest of this session; already recorded in metaBackfillAttemptedRef
        }
      }
    };

    void runBackfill();

    return () => {
      cancelled = true;
    };
  }, [entries, isOnline]);

  // Quietly backfill missing details on linked wishlist items when opening the Wishlist tab
  // (cache-first, at most 1 network request per second)
  useEffect(() => {
    if (activeTab !== 'wishlist') return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const pending = wishlistItems.filter((item) => {
      if (isSampleItem(item) || item.linkState === 'unresolved') return false;
      if (!isWishlistItemLinked(item)) return false;
      if (wishlistBackfillAttemptedRef.current.has(item.id)) return false;
      if (item.type === 'book') {
        return (
          Boolean(item.olWorkKey?.trim()) &&
          (!item.description || !item.pageCount || !item.publisher || !item.olRating)
        );
      }
      return (
        Boolean(item.imdbId?.trim()) &&
        Boolean(CONFIG.OMDB_API_KEY) &&
        (!item.plot || !item.runtimeMinutes || !item.genres?.length || !item.imdbRating)
      );
    });

    if (pending.length === 0) return;

    for (const item of pending) {
      wishlistBackfillAttemptedRef.current.add(item.id);
    }

    let cancelled = false;
    const queue = [...pending];

    const runWishlistBackfill = async () => {
      let lastNetworkAt = 0;
      while (!cancelled && queue.length > 0) {
        const target = queue.shift();
        if (!target) break;

        try {
          if (target.type === 'book' && target.olWorkKey) {
            const cached = await getCachedBookDetails(target.olWorkKey);
            if (cancelled) return;
            if (cached) {
              const patch = buildWishlistPatchFromDetails(target, cached);
              if (Object.keys(patch).length > 0) {
                await updateWishlistItemFields(target.id, patch);
              }
              continue;
            }
          } else if (target.type !== 'book' && target.imdbId) {
            const cached = await getCachedOmdbDetails(target.imdbId);
            if (cancelled) return;
            if (cached) {
              const patch = buildWishlistPatchFromDetails(target, cached);
              if (Object.keys(patch).length > 0) {
                await updateWishlistItemFields(target.id, patch);
              }
              continue;
            }
          }

          const elapsed = Date.now() - lastNetworkAt;
          if (lastNetworkAt > 0 && elapsed < 1000) {
            await new Promise((resolve) => window.setTimeout(resolve, 1000 - elapsed));
          }
          if (cancelled) return;

          lastNetworkAt = Date.now();
          const details = await fetchEntryDetails(
            target.type,
            target.externalId ?? '',
            target.title,
            undefined,
            target.releaseYear,
            {
              imdbId: target.imdbId,
              olWorkKey: target.olWorkKey,
              author: target.authors?.[0] ?? target.creator,
            }
          );
          if (cancelled || !details) continue;
          const patch = buildWishlistPatchFromDetails(target, details);
          if (Object.keys(patch).length > 0) {
            await updateWishlistItemFields(target.id, patch);
          }
        } catch {
          // Skip for this session; already recorded in wishlistBackfillAttemptedRef
        }
      }
    };

    void runWishlistBackfill();

    return () => {
      cancelled = true;
    };
  }, [activeTab, wishlistItems, isOnline]);

  // Quietly fill the local IndexedDB posterCache in the background (1 req/sec).
  // Skips already-cached items, sample/unresolved items, and types hidden in Settings.
  useEffect(() => {
    if (!entriesLoaded || !wishlistLoaded) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const targets: Array<{ item: Entry | WishlistItem; kind: 'entry' | 'wishlist'; key: string }> =
      [];

    for (const entry of entries) {
      if (isSampleItem(entry) || entry.linkState === 'unresolved') continue;
      if (!imageVisibility[entry.type]) continue;
      if (getItemPosterCandidates(entry).length === 0) continue;
      const key = getEntryPosterCacheKey(entry.id);
      if (posterCacheAttemptedRef.current.has(key)) continue;
      targets.push({ item: entry, kind: 'entry', key });
    }

    for (const item of wishlistItems) {
      if (isSampleItem(item) || item.linkState === 'unresolved') continue;
      if (!imageVisibility[item.type]) continue;
      if (getItemPosterCandidates(item).length === 0) continue;
      const key = getWishlistPosterCacheKey(item.id);
      if (posterCacheAttemptedRef.current.has(key)) continue;
      targets.push({ item, kind: 'wishlist', key });
    }

    if (targets.length === 0) return;

    let cancelled = false;

    const runPosterCacheFill = async () => {
      let lastNetworkAt = 0;

      for (const target of targets) {
        if (cancelled) break;
        if (typeof navigator !== 'undefined' && !navigator.onLine) break;
        if (!imageVisibility[target.item.type]) continue;

        const candidates = getItemPosterCandidates(target.item);
        if (candidates.length === 0) continue;

        // Skip entries already cached in posterCache with a valid matching sourceUrl
        const existing = await getPosterCacheRecord(target.key);
        if (cancelled) break;
        if (existing?.blob && existing.blob.size > 0 && candidates.includes(existing.sourceUrl)) {
          posterCacheAttemptedRef.current.add(target.key);
          continue;
        }

        const elapsed = Date.now() - lastNetworkAt;
        if (lastNetworkAt > 0 && elapsed < 1000) {
          await new Promise((resolve) => window.setTimeout(resolve, 1000 - elapsed));
        }
        if (cancelled) break;

        posterCacheAttemptedRef.current.add(target.key);
        lastNetworkAt = Date.now();
        await cacheItemPoster(target.item, target.kind, { imageVisibility });
      }
    };

    void runPosterCacheFill();

    return () => {
      cancelled = true;
    };
  }, [entriesLoaded, wishlistLoaded, entries, wishlistItems, imageVisibility, isOnline, cacheFillTrigger]);

  const currentYearEntries = useMemo(
    () => entries.filter((entry) => getEntryYear(entry.consumedAt) === currentYear),
    [entries, currentYear]
  );

  const missingPosterEligible = useMemo(
    () =>
      entries.filter((entry) => {
        if (isSampleItem(entry) || entry.linkState === 'unresolved') return false;
        if (entry.type === 'book') {
          if (isTrustedLink(entry) && !entry.olWorkKey?.trim()) return false;
          return (!entry.coverId || !entry.coverEditionKey) && entry.title.trim().length > 0;
        }
        if (isTrustedLink(entry) && !entry.imdbId?.trim()) return false;
        return (
          (!entry.posterUrl || isLegacyBlockedPosterUrl(entry.posterUrl) || entry.needsRefresh) &&
          (entry.externalId.trim().length > 0 ||
            Boolean(entry.imdbId) ||
            entry.title.trim().length > 0)
        );
      }),
    [entries]
  );

  const timelineDetailEntries = useMemo(() => {
    if (!timelineDetail) return [];
    return entries.filter(
      (entry) =>
        getEntryYear(entry.consumedAt) === timelineDetail.year &&
        entry.type === timelineDetail.type
    );
  }, [entries, timelineDetail]);

  const activeDetailEntry = useMemo(() => {
    if (!detailEntryId) return null;
    return entries.find((entry) => entry.id === detailEntryId) ?? null;
  }, [entries, detailEntryId]);

  const activeBookDetail = activeDetailEntry?.type === 'book' ? activeDetailEntry : null;
  const activeMediaDetail =
    activeDetailEntry && activeDetailEntry.type !== 'book' ? activeDetailEntry : null;
  const activeWishlistDetail = useMemo(() => {
    if (!wishlistDetailId) return null;
    return wishlistItems.find((item) => item.id === wishlistDetailId) ?? null;
  }, [wishlistItems, wishlistDetailId]);

  const activeShareCardEntry = useMemo(() => {
    if (!shareCardEntryId) return null;
    return entries.find((entry) => entry.id === shareCardEntryId) ?? null;
  }, [entries, shareCardEntryId]);

  const entryMatchIndex = useMemo(() => buildEntryMatchIndex(entries), [entries]);
  const activeWishlistMatchedEntry = useMemo(() => {
    if (!activeWishlistDetail) return null;
    return findMatchesInIndex(activeWishlistDetail, entryMatchIndex)[0] ?? null;
  }, [activeWishlistDetail, entryMatchIndex]);
  const activeShareCardTimesCount = useMemo(() => {
    if (!activeShareCardEntry) return 1;
    const count = findMatchesInIndex(activeShareCardEntry, entryMatchIndex).length;
    return count > 0 ? count : 1;
  }, [activeShareCardEntry, entryMatchIndex]);

  // Android hardware back button handling:
  // close top-most overlay first -> Share card -> Feedback sheet -> Settings -> clear active search
  // -> go back from year detail -> return to "This year" -> exit
  useBackButton(() => {
    if (linkTarget !== null) {
      setLinkTarget(null);
      return true;
    }
    if (confirmRemoveWishlistDup !== null) {
      setConfirmRemoveWishlistDup(null);
      return true;
    }
    if (wishlistDuplicateModal !== null) {
      setWishlistDuplicateModal(null);
      return true;
    }
    if (shareCardEntryId !== null) {
      shareCardCloseGuardRef.current();
      return true;
    }
    if (feedbackMode !== null) {
      setFeedbackMode(null);
      return true;
    }
    if (activeMediaDetail !== null) {
      mediaDetailCloseGuardRef.current();
      return true;
    }
    if (detailEntryId !== null) {
      setDetailEntryId(null);
      return true;
    }
    if (recordOpen) {
      recordCloseGuardRef.current();
      return true;
    }
    if (wishlistFormOpen) {
      wishlistCloseGuardRef.current();
      return true;
    }
    if (activeWishlistDetail !== null) {
      wishlistDetailCloseGuardRef.current();
      return true;
    }
    if (posterCheckOpen) {
      posterCheckCloseGuardRef.current();
      return true;
    }
    if (settingsOpen) {
      settingsCloseGuardRef.current();
      return true;
    }
    if (activeTab === 'timeline' && timelineDetail !== null) {
      setTimelineDetail(null);
      return true;
    }
    if (searchQueries[activeTab].trim().length > 0) {
      searchClearRefs.current[activeTab]();
      return true;
    }
    if (activeTab !== 'current') {
      setActiveTab('current');
      return true;
    }
    return false;
  });

  const handleTabChange = (nextTab: TabKey) => {
    setActiveTab(nextTab);
    if (nextTab !== 'timeline') {
      setTimelineDetail(null);
    }
    window.scrollTo({ top: 0 });
  };

  const setTabSearchQuery = useCallback((tab: TabKey, next: string) => {
    setSearchQueries((prev) => (prev[tab] === next ? prev : { ...prev, [tab]: next }));
  }, []);

  const handleOpenAdd = () => {
    setRecordWishlistPrefill(null);
    setRemoveMatchingWishlistOnEdit(false);
    setEditingEntry(null);
    setRecordSessionKey((k) => k + 1);
    setRecordOpen(true);
  };

  const handleOpenEdit = (entry: Entry) => {
    setDetailEntryId(null);
    setWishlistDetailId(null);
    setWishlistFormOpen(false);
    setEditingWishlistItem(null);
    setWishlistFocusPicker(false);
    setWishlistDuplicateModal(null);
    setConfirmRemoveWishlistDup(null);
    setRecordWishlistPrefill(null);
    setRemoveMatchingWishlistOnEdit(false);
    setEditingEntry(entry);
    setRecordSessionKey((k) => k + 1);
    setRecordOpen(true);
  };

  const startRecordFromWishlist = async (item: WishlistItem) => {
    const duplicate = await findSameYearDuplicate(
      {
        type: item.type,
        title: item.title,
        releaseYear: item.releaseYear,
        imdbId: item.imdbId,
        olWorkKey: item.olWorkKey,
      },
      currentYear
    );

    if (duplicate) {
      setWishlistDuplicateModal({ item, existing: duplicate });
      return;
    }

    setWishlistDetailId(null);
    setWishlistFormOpen(false);
    setEditingWishlistItem(null);
    setWishlistFocusPicker(false);
    setEditingEntry(null);
    setRemoveMatchingWishlistOnEdit(false);
    setRecordWishlistPrefill(item);
    setRecordSessionKey((k) => k + 1);
    setRecordOpen(true);
  };

  const handleUpdateExistingFromWishlistDuplicate = () => {
    if (!wishlistDuplicateModal) return;
    const { item, existing } = wishlistDuplicateModal;
    const merged = mergeEmptyEntryFields(existing, item);

    setWishlistDuplicateModal(null);
    setWishlistDetailId(null);
    setWishlistFormOpen(false);
    setEditingWishlistItem(null);
    setWishlistFocusPicker(false);
    setEditingEntry(merged);
    setRecordWishlistPrefill(item);
    setRemoveMatchingWishlistOnEdit(false);
    setRecordSessionKey((k) => k + 1);
    setRecordOpen(true);
  };

  const handleUpdateExistingFromRecordDuplicate = (
    existingEntry: Entry,
    incomingDraft: Entry,
    changes: DuplicateFormChanges,
    activeWishlistPrefill: WishlistItem | null
  ) => {
    const merged = mergeEmptyEntryFields(existingEntry, incomingDraft);
    if (changes.rating) merged.rating = incomingDraft.rating;
    if (changes.remarks) merged.remarks = incomingDraft.remarks;
    if (changes.watchedLanguage) merged.watchedLanguage = incomingDraft.watchedLanguage;
    if (changes.rewatchable) merged.rewatchable = incomingDraft.rewatchable;
    if (changes.consumedAt) merged.consumedAt = incomingDraft.consumedAt;
    if (existingEntry.type === 'tv') {
      merged.watchedSeasons = mergeWatchedSeasons(
        existingEntry.watchedSeasons,
        incomingDraft.watchedSeasons
      );
    }

    setEditingEntry(merged);
    setRecordWishlistPrefill(activeWishlistPrefill);
    setRemoveMatchingWishlistOnEdit(true);
    setRecordSessionKey((k) => k + 1);
    setRecordOpen(true);
  };

  const handleSaveEntry = async (
    entry: Entry,
    isEdit: boolean,
    wishlistIdsToRemove: string[] = []
  ) => {
    const cameFromRecordIt = recordWishlistPrefill !== null;

    if (wishlistIdsToRemove.length > 0) {
      try {
        await saveEntryAndRemoveWishlistItems(entry, wishlistIdsToRemove);
      } catch {
        showToast('Could not save entry');
        return;
      }
      void cacheItemPoster(entry, 'entry', { imageVisibility });
      setRecordOpen(false);
      setEditingEntry(null);
      setRecordWishlistPrefill(null);
      setRemoveMatchingWishlistOnEdit(false);
      setWishlistDetailId(null);

      const entryYear = getEntryYear(entry.consumedAt);
      if (cameFromRecordIt) {
        setActiveTab('wishlist');
      } else if (!isEdit && entryYear === currentYear) {
        setSelectedType(entry.type);
      }
      showToast(
        isEdit
          ? `Updated "${entry.title}" and removed from your wishlist.`
          : 'Recorded! Removed from your wishlist.'
      );
      return;
    }

    await saveEntry(entry);
    void cacheItemPoster(entry, 'entry', { imageVisibility });
    setRecordOpen(false);
    setEditingEntry(null);
    setRecordWishlistPrefill(null);
    setRemoveMatchingWishlistOnEdit(false);

    const entryYear = getEntryYear(entry.consumedAt);
    if (cameFromRecordIt) {
      setActiveTab('wishlist');
    } else if (!isEdit && entryYear === currentYear) {
      setSelectedType(entry.type);
    }

    if (isEdit) {
      showToast(`Updated "${entry.title}"`);
    } else if (entryYear < currentYear) {
      showToast(`Added to ${entryYear} on Timeline`);
    } else if (entryYear > currentYear) {
      showToast(`Saved for ${entryYear}`);
    } else {
      showToast(`Added to ${getTypeLabel(entry.type, true)}`);
    }
  };

  const handleRefreshEntryDetails = useCallback(
    async (entry: Entry, manual: boolean): Promise<boolean> => {
      if (isSampleItem(entry)) return false;
      if (!manual && entry.linkState === 'unresolved') return false;
      if (
        !entry.externalId.trim() &&
        !entry.imdbId &&
        !entry.olWorkKey &&
        !entry.title.trim()
      ) {
        return false;
      }
      const hadExactId =
        entry.type === 'book' ? Boolean(entry.olWorkKey?.trim()) : Boolean(entry.imdbId?.trim());
      try {
        const details = await fetchEntryDetails(
          entry.type,
          entry.externalId,
          entry.title,
          undefined,
          entry.releaseYear,
          {
            imdbId: entry.imdbId,
            olWorkKey: entry.olWorkKey,
            author: entry.authors?.[0] ?? entry.creator,
            bypassCache: manual,
          }
        );
        if (!details) {
          // Never clear existing data or mark entries with an imdbId as unresolved
          return false;
        }

        const patch = buildEntryPatchFromDetails(entry, details);
        if (entry.needsRefresh) patch.needsRefresh = undefined;
        if (!hadExactId && !isTrustedLink(entry)) {
          patch.linkState = 'auto';
        }
        const mergedEntry = { ...entry, ...patch };
        if (Object.keys(patch).length > 0) {
          await updateEntryFields(entry.id, patch);
          void cacheItemPoster(mergedEntry, 'entry', { force: manual, imageVisibility });
          return true;
        }
        if (manual) {
          void cacheItemPoster(mergedEntry, 'entry', { force: true, imageVisibility });
        }
        return false;
      } catch {
        return false;
      }
    },
    [imageVisibility]
  );

  const handleFixMissingPosters = async (
    onProgress: (progress: PosterFixProgress) => void
  ): Promise<void> => {
    const targets = missingPosterEligible;
    if (targets.length === 0) {
      showToast('No missing posters to fix');
      return;
    }

    let fixedCount = 0;
    let lastBookRequestAt = 0;

    for (let i = 0; i < targets.length; i += 1) {
      const target = targets[i];
      if (isSampleItem(target) || target.linkState === 'unresolved') {
        onProgress({ done: i + 1, total: targets.length, currentTitle: target.title });
        continue;
      }
      try {
        if (target.type === 'book') {
          if (isTrustedLink(target) && !target.olWorkKey?.trim()) {
            onProgress({ done: i + 1, total: targets.length, currentTitle: target.title });
            continue;
          }
          const hadExactKey = Boolean(target.olWorkKey?.trim());
          const author = target.authors?.[0] ?? target.creator;
          // Respect 1 request per second rate limit for Open Library lookups
          const elapsed = Date.now() - lastBookRequestAt;
          if (lastBookRequestAt > 0 && elapsed < 1000) {
            await new Promise((resolve) => window.setTimeout(resolve, 1000 - elapsed));
          }
          const lookup = await lookupOpenLibraryBookCover({
            olWorkKey: target.olWorkKey,
            title: target.title,
            author,
            year: target.releaseYear,
            bypassCache: false,
          });
          if (lookup && !lookup.fromCache) {
            lastBookRequestAt = Date.now();
          }
          if (lookup) {
            const patch: Partial<Entry> = {};
            if (lookup.coverId && lookup.coverId !== target.coverId) {
              patch.coverId = lookup.coverId;
            }
            if (lookup.coverEditionKey && lookup.coverEditionKey !== target.coverEditionKey) {
              patch.coverEditionKey = lookup.coverEditionKey;
            }
            if (lookup.isbn && !target.isbn) {
              patch.isbn = lookup.isbn;
            }
            if (lookup.olWorkKey && !target.olWorkKey) {
              patch.olWorkKey = lookup.olWorkKey;
            }
            if (lookup.posterUrl && !target.posterUrl) {
              patch.posterUrl = lookup.posterUrl;
            }
            if (!hadExactKey && !isTrustedLink(target)) {
              patch.linkState = 'auto';
            }
            if (Object.keys(patch).length > 0) {
              await updateEntryFields(target.id, patch);
              void cacheItemPoster({ ...target, ...patch }, 'entry', { imageVisibility });
              if (patch.coverId || patch.coverEditionKey || patch.posterUrl) {
                fixedCount += 1;
              }
            }
          }
        } else {
          if (isTrustedLink(target) && !target.imdbId?.trim()) {
            onProgress({ done: i + 1, total: targets.length, currentTitle: target.title });
            continue;
          }
          const hadExactId = Boolean(target.imdbId?.trim());
          const details = await fetchEntryDetails(
            target.type,
            target.externalId,
            target.title,
            undefined,
            target.releaseYear,
            { imdbId: target.imdbId }
          );
          if (details) {
            const patch = buildEntryPatchFromDetails(target, details);
            if (!hadExactId && !isTrustedLink(target)) {
              patch.linkState = 'auto';
            }
            if (details.posterUrl) fixedCount += 1;
            if (Object.keys(patch).length > 0) {
              await updateEntryFields(target.id, patch);
              void cacheItemPoster({ ...target, ...patch }, 'entry', { imageVisibility });
            }
          }
        }
      } catch {
        // Keep processing remaining entries
      }
      onProgress({ done: i + 1, total: targets.length, currentTitle: target.title });
    }

    showToast(
      fixedCount > 0
        ? `Updated ${fixedCount} of ${targets.length} covers & posters`
        : 'No new covers or posters found'
    );
  };

  const handleDeleteEntry = async (id: string) => {
    await deleteEntry(id);
    setDetailEntryId(null);
    showToast('Entry removed');
  };

  const handleSaveYearNote = async (year: number, text: string) => {
    await saveYearNote(year, text);
    showToast(text.trim() ? `Saved note for ${year}` : `Reset ${year} summary`);
  };

  const handleOpenAddWishlist = () => {
    setWishlistDetailId(null);
    setWishlistFocusPicker(false);
    setEditingWishlistItem(null);
    setWishlistFormOpen(true);
  };

  const handleOpenEditWishlist = (item: WishlistItem, focusPicker = false) => {
    setWishlistDetailId(null);
    setWishlistFocusPicker(focusPicker);
    setEditingWishlistItem(item);
    setWishlistFormOpen(true);
  };

  const handleSaveWishlistItem = async (item: WishlistItem, isEdit: boolean) => {
    await saveWishlistItem(item);
    void cacheItemPoster(item, 'wishlist', { imageVisibility });
    setWishlistFormOpen(false);
    setEditingWishlistItem(null);
    setWishlistFocusPicker(false);
    showToast(isEdit ? `Updated "${item.title}"` : 'Added to Wishlist');
  };

  const handleDeleteWishlistItem = async (id: string) => {
    await deleteWishlistItem(id);
    setWishlistDetailId(null);
    setWishlistFormOpen(false);
    setEditingWishlistItem(null);
    setWishlistFocusPicker(false);
    showToast('Removed from Wishlist');
  };

  const handleRefreshWishlistDetails = useCallback(
    async (item: WishlistItem, manual: boolean): Promise<boolean> => {
      if (isSampleItem(item)) return false;
      if (!manual && item.linkState === 'unresolved') return false;
      if (!isWishlistItemLinked(item)) return false;
      const hadExactId =
        item.type === 'book' ? Boolean(item.olWorkKey?.trim()) : Boolean(item.imdbId?.trim());
      try {
        const details = await fetchEntryDetails(
          item.type,
          item.externalId ?? '',
          item.title,
          undefined,
          item.releaseYear,
          {
            imdbId: item.imdbId,
            olWorkKey: item.olWorkKey,
            author: item.authors?.[0] ?? item.creator,
            bypassCache: manual,
          }
        );
        if (!details) {
          // Never clear existing data or mark linked items unresolved on failed lookup
          return false;
        }
        const patch = buildWishlistPatchFromDetails(item, details);
        if (!hadExactId && !isTrustedLink(item)) {
          patch.linkState = 'auto';
        }
        const mergedItem = { ...item, ...patch };
        if (Object.keys(patch).length > 0) {
          await updateWishlistItemFields(item.id, patch);
          void cacheItemPoster(mergedItem, 'wishlist', { force: manual, imageVisibility });
          return true;
        }
        if (manual) {
          void cacheItemPoster(mergedItem, 'wishlist', { force: true, imageVisibility });
        }
        return false;
      } catch {
        return false;
      }
    },
    [imageVisibility]
  );

  const handleUnlinkEntry = useCallback(
    async (entry: Entry) => {
      await updateEntryFields(entry.id, buildUnlinkedEntryPatch());
      showToast('Unlinked details');
    },
    [showToast]
  );

  const handleUnlinkWishlist = useCallback(
    async (item: WishlistItem) => {
      await updateWishlistItemFields(item.id, buildUnlinkedWishlistPatch());
      showToast('Unlinked details');
    },
    [showToast]
  );

  const handlePickLinkedTitle = useCallback(
    async (suggestion: Suggestion, details: EntryDetails | null) => {
      if (!linkTarget) return;
      if (linkTarget.kind === 'entry') {
        const patch = buildEntryPatchFromSuggestion(linkTarget.item, suggestion, details);
        await updateEntryFields(linkTarget.item.id, patch);
        void cacheItemPoster({ ...linkTarget.item, ...patch }, 'entry', {
          force: true,
          imageVisibility,
        });
        showToast(`Linked to "${suggestion.title}"`);
      } else {
        const patch = buildWishlistPatchFromSuggestion(linkTarget.item, suggestion, details);
        await updateWishlistItemFields(linkTarget.item.id, patch);
        void cacheItemPoster({ ...linkTarget.item, ...patch }, 'wishlist', {
          force: true,
          imageVisibility,
        });
        showToast(`Linked to "${suggestion.title}"`);
      }
    },
    [linkTarget, showToast, imageVisibility]
  );

  const handleRecheckLinkedDetails = useCallback(
    async (onProgress: (progress: LinkRecheckProgress) => void): Promise<LinkRecheckResult> => {
      const result = await recheckLinkedDetails({ onProgress });
      showToast(result.summary);
      return result;
    },
    [showToast]
  );

  const handleExport = async () => {
    try {
      const payload = await exportAllData();
      const mode = await exportBackupFile({
        ...payload,
        settings: { imageVisibility, showWishlistCount },
      });
      showToast(mode === 'shared' ? 'Backup ready to share' : 'Backup downloaded');
    } catch {
      showToast('Could not export backup');
    }
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const payload = parseBackupFile(text);
      replaceImageVisibility(payload.settings?.imageVisibility);
      replaceShowWishlistCount(payload.settings?.showWishlistCount);
      const summary = await importBackupData(payload);
      // Cached posters are excluded from backup files; re-trigger quiet background cache fill
      posterCacheAttemptedRef.current.clear();
      setCacheFillTrigger((n) => n + 1);
      if (
        summary.entriesAdded === 0 &&
        summary.notesImported === 0 &&
        summary.wishlistAdded === 0
      ) {
        const totalSkipped = summary.entriesSkipped + summary.wishlistSkipped;
        showToast(
          totalSkipped > 0 ? `Nothing new (${totalSkipped} skipped)` : 'No entries found in backup'
        );
        return;
      }
      const parts: string[] = [];
      if (summary.entriesAdded > 0) {
        parts.push(`${summary.entriesAdded} ${summary.entriesAdded === 1 ? 'entry' : 'entries'}`);
      }
      if (summary.wishlistAdded > 0) {
        parts.push(`${summary.wishlistAdded} wishlist`);
      }
      const totalSkipped = summary.entriesSkipped + summary.wishlistSkipped;
      const skipPart = totalSkipped > 0 ? `, ${totalSkipped} skipped` : '';
      showToast(`Imported ${parts.join(', ') || 'backup'}${skipPart}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not import backup';
      showToast(message);
    }
  };

  const handleLoadSampleData = async () => {
    const samples = buildSampleEntries(currentYear);
    const sampleWishlist = buildSampleWishlistItems(todayISO);
    const [addedEntries, addedWishlist] = await Promise.all([
      addSampleEntries(samples),
      addSampleWishlistItems(sampleWishlist),
    ]);
    if (addedEntries === 0 && addedWishlist === 0) {
      showToast('Sample data is already loaded');
      return;
    }
    const parts: string[] = [];
    if (addedEntries > 0) parts.push(`${addedEntries} entries`);
    if (addedWishlist > 0) parts.push(`${addedWishlist} wishlist items`);
    showToast(`Loaded ${parts.join(' & ')}`);
  };

  const handleDeleteAll = async () => {
    await clearAllData();
    setDetailEntryId(null);
    setTimelineDetail(null);
    setWishlistDetailId(null);
    setWishlistFormOpen(false);
    setEditingWishlistItem(null);
    setWishlistFocusPicker(false);
    setRecordWishlistPrefill(null);
    setRemoveMatchingWishlistOnEdit(false);
    setWishlistDuplicateModal(null);
    setConfirmRemoveWishlistDup(null);
    bgAttemptedRef.current.clear();
    metaBackfillAttemptedRef.current.clear();
    wishlistBackfillAttemptedRef.current.clear();
    posterCacheAttemptedRef.current.clear();
    showToast('All data deleted');
  };

  return (
    <div className="min-h-dvh w-full bg-[#EDEAE2] dark:bg-[#0B0A09]">
      {/* Centered phone-width container for desktop preview */}
      <div
        className="relative mx-auto min-h-dvh w-full bg-canvas text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_12px_48px_rgba(0,0,0,0.08)] dark:bg-canvas-dark dark:text-ink-dark dark:shadow-[0_0_0_1px_rgba(255,255,255,0.04),0_12px_48px_rgba(0,0,0,0.5)] max-[520px]:shadow-none"
        style={{ maxWidth: `${CONFIG.MAX_APP_WIDTH_PX}px` }}
      >
        <main>
          {activeTab === 'current' && (
            <ThisYearPage
              currentYear={currentYear}
              selectedType={selectedType}
              onSelectType={setSelectedType}
              sortOption={homeSort}
              onSortChange={setHomeSort}
              entries={currentYearEntries}
              isDark={isDark}
              imageVisibility={imageVisibility}
              onSelectEntry={(entry) => setDetailEntryId(entry.id)}
              onAddNew={handleOpenAdd}
              onOpenSettings={() => setSettingsOpen(true)}
              isSimulatedDate={isSimulated}
              searchQuery={searchQueries.current}
              onSearchQueryChange={(next) => setTabSearchQuery('current', next)}
              registerSearchClear={(fn) => {
                searchClearRefs.current.current = fn;
              }}
            />
          )}

          {activeTab === 'timeline' && timelineDetail === null && (
            <TimelinePage
              currentYear={currentYear}
              entries={entries}
              yearNotes={yearNotes}
              isDark={isDark}
              imageVisibility={imageVisibility}
              onSaveYearNote={handleSaveYearNote}
              onOpenYearCategory={(year, type) => setTimelineDetail({ year, type })}
              onSelectEntry={(entry) => setDetailEntryId(entry.id)}
              searchQuery={searchQueries.timeline}
              onSearchQueryChange={(next) => setTabSearchQuery('timeline', next)}
              registerSearchClear={(fn) => {
                searchClearRefs.current.timeline = fn;
              }}
            />
          )}

          {activeTab === 'timeline' && timelineDetail !== null && (
            <YearDetailPage
              year={timelineDetail.year}
              type={timelineDetail.type}
              entries={timelineDetailEntries}
              sortOption={yearDetailSort}
              onSortChange={setYearDetailSort}
              isDark={isDark}
              imageVisibility={imageVisibility}
              onBack={() => setTimelineDetail(null)}
              onSelectEntry={(entry) => setDetailEntryId(entry.id)}
            />
          )}

          {activeTab === 'wishlist' && (
            <WishlistPage
              items={wishlistItems}
              entryMatchIndex={entryMatchIndex}
              isDark={isDark}
              imageVisibility={imageVisibility}
              onAddNew={handleOpenAddWishlist}
              onSelectItem={(item) => setWishlistDetailId(item.id)}
              onRecordItem={(item) => void startRecordFromWishlist(item)}
              onDeleteItem={handleDeleteWishlistItem}
              searchQuery={searchQueries.wishlist}
              onSearchQueryChange={(next) => setTabSearchQuery('wishlist', next)}
              registerSearchClear={(fn) => {
                searchClearRefs.current.wishlist = fn;
              }}
            />
          )}
        </main>

        {/* Bottom navigation bar */}
        {!settingsOpen &&
          !posterCheckOpen &&
          !recordOpen &&
          !wishlistFormOpen &&
          !activeMediaDetail &&
          !activeWishlistDetail && (
            <BottomNav
              activeTab={activeTab}
              onChange={handleTabChange}
              wishlistCount={wishlistCount}
              showWishlistCount={showWishlistCount}
            />
          )}

        {/* Full-screen Settings page sliding in over Home */}
        {settingsOpen && (
          <SettingsPage
            theme={theme}
            onThemeChange={setTheme}
            showWishlistCount={showWishlistCount}
            onSetShowWishlistCount={setShowWishlistCount}
            imageVisibility={imageVisibility}
            onSetTypeImageVisible={setTypeImageVisible}
            entryCount={entries.length}
            wishlistCount={wishlistCount ?? wishlistItems.length}
            missingPosterEligibleCount={missingPosterEligible.length}
            simulatedDate={simulatedDate}
            todayISO={todayISO}
            onSetSimulatedDate={(dateISO) => {
              setSimulatedDate(dateISO);
              setTimelineDetail(null);
              showToast(dateISO ? `Simulating ${dateISO}` : 'Reset to today’s date');
            }}
            onExport={handleExport}
            onImportFile={handleImportFile}
            onLoadSampleData={handleLoadSampleData}
            onFixMissingPosters={handleFixMissingPosters}
            onRecheckLinkedDetails={handleRecheckLinkedDetails}
            onOpenPosterCheck={() => setPosterCheckOpen(true)}
            onDeleteAll={handleDeleteAll}
            onBack={() => setSettingsOpen(false)}
            onOpenFeedback={(mode) => setFeedbackMode(mode)}
            registerCloseGuard={(guard) => {
              settingsCloseGuardRef.current = guard;
            }}
          />
        )}

        {/* Full-screen Poster check tool (Settings > Developer > Poster check) */}
        {posterCheckOpen && (
          <PosterCheckPage
            imageVisibility={imageVisibility}
            onClose={() => setPosterCheckOpen(false)}
            onOpenEntry={(entryId) => setDetailEntryId(entryId)}
            onOpenWishlist={(itemId) => setWishlistDetailId(itemId)}
            registerCloseGuard={(guard) => {
              posterCheckCloseGuardRef.current = guard;
            }}
          />
        )}

        {/* Feedback bottom sheet (Bug report / Suggestion) */}
        <FeedbackSheet
          mode={feedbackMode}
          theme={theme}
          todayISO={todayISO}
          onClose={() => setFeedbackMode(null)}
        />

        {/* Book detail bottom sheet (unchanged layout) */}
        <EntryDetailSheet
          entry={activeBookDetail}
          isDark={isDark}
          hideImage={activeBookDetail ? !imageVisibility[activeBookDetail.type] : false}
          zIndexClass={
            recordOpen || wishlistFormOpen || activeWishlistDetail || posterCheckOpen
              ? 'z-[60]'
              : 'z-50'
          }
          onClose={() => setDetailEntryId(null)}
          onEdit={handleOpenEdit}
          onChangeLinkedTitle={(entry) => setLinkTarget({ kind: 'entry', item: entry })}
          onUnlink={(entry) => void handleUnlinkEntry(entry)}
          onShareCard={(entry) => setShareCardEntryId(entry.id)}
          onDelete={(id) => void handleDeleteEntry(id)}
          onRefreshDetails={async (entry, manual) => {
            const ok = await handleRefreshEntryDetails(entry, manual);
            if (manual) {
              showToast(ok ? 'Details refreshed' : 'Could not refresh details');
            }
            return ok;
          }}
        />

        {/* Full-screen Movie / TV Series detail page */}
        {activeMediaDetail && (
          <MediaDetailPage
            entry={activeMediaDetail}
            isDark={isDark}
            hideImage={!imageVisibility[activeMediaDetail.type]}
            zIndexClass={
              recordOpen || wishlistFormOpen || activeWishlistDetail || posterCheckOpen
                ? 'z-[60]'
                : 'z-50'
            }
            onClose={() => setDetailEntryId(null)}
            onEdit={handleOpenEdit}
            onChangeLinkedTitle={(entry) => setLinkTarget({ kind: 'entry', item: entry })}
            onUnlink={(entry) => void handleUnlinkEntry(entry)}
            onShareCard={(entry) => setShareCardEntryId(entry.id)}
            onDelete={(id) => void handleDeleteEntry(id)}
            onRefreshDetails={async (entry, manual) => {
              const ok = await handleRefreshEntryDetails(entry, manual);
              if (manual) {
                showToast(ok ? 'Details refreshed' : 'Could not refresh details');
              }
              return ok;
            }}
            registerCloseGuard={(guard) => {
              mediaDetailCloseGuardRef.current = guard;
            }}
          />
        )}

        {/* Full-screen Share card page */}
        {activeShareCardEntry && (
          <ShareCardPage
            entry={activeShareCardEntry}
            timesCount={activeShareCardTimesCount}
            isDark={isDark}
            onClose={() => setShareCardEntryId(null)}
            onToast={showToastObj}
            registerCloseGuard={(guard) => {
              shareCardCloseGuardRef.current = guard;
            }}
          />
        )}

        {/* Read-only Wishlist item detail view */}
        {activeWishlistDetail && (
          <WishlistDetailView
            item={activeWishlistDetail}
            matchedEntry={activeWishlistMatchedEntry}
            isDark={isDark}
            hideImage={!imageVisibility[activeWishlistDetail.type]}
            isOnline={isOnline}
            zIndexClass={posterCheckOpen ? 'z-[60]' : 'z-40'}
            onClose={() => setWishlistDetailId(null)}
            onRecordIt={(item) => void startRecordFromWishlist(item)}
            onViewRecordedEntry={(entryId) => setDetailEntryId(entryId)}
            onEdit={handleOpenEditWishlist}
            onChangeLinkedTitle={(item) => setLinkTarget({ kind: 'wishlist', item })}
            onUnlink={(item) => void handleUnlinkWishlist(item)}
            onDelete={(id) => void handleDeleteWishlistItem(id)}
            onRefreshDetails={async (item, manual) => {
              const ok = await handleRefreshWishlistDetails(item, manual);
              if (manual) {
                showToast(ok ? 'Details refreshed' : 'Could not refresh details');
              }
              return ok;
            }}
            registerCloseGuard={(guard) => {
              wishlistDetailCloseGuardRef.current = guard;
            }}
          />
        )}

        {/* Full-screen Record / Edit page */}
        {recordOpen && (
          <RecordPage
            key={recordSessionKey}
            initialType={selectedType}
            editingEntry={editingEntry}
            wishlistPrefill={recordWishlistPrefill}
            removeMatchingWishlistOnEdit={removeMatchingWishlistOnEdit}
            wishlistItems={wishlistItems}
            todayISO={todayISO}
            isDark={isDark}
            isOnline={isOnline}
            onSave={handleSaveEntry}
            onViewRecordedEntry={(entryId) => setDetailEntryId(entryId)}
            onUpdateExistingFromDuplicate={handleUpdateExistingFromRecordDuplicate}
            onCancel={() => {
              const returnToWishlist = recordWishlistPrefill !== null;
              setRecordOpen(false);
              setEditingEntry(null);
              setRecordWishlistPrefill(null);
              setRemoveMatchingWishlistOnEdit(false);
              if (returnToWishlist) {
                setActiveTab('wishlist');
              }
            }}
            registerCloseGuard={(guard) => {
              recordCloseGuardRef.current = guard;
            }}
          />
        )}

        {/* Full-screen Wishlist Add / Edit page */}
        {wishlistFormOpen && (
          <WishlistFormPage
            editingItem={editingWishlistItem}
            todayISO={todayISO}
            isDark={isDark}
            isOnline={isOnline}
            focusPickerOnOpen={wishlistFocusPicker}
            onSave={handleSaveWishlistItem}
            onRecordIt={(item) => void startRecordFromWishlist(item)}
            onViewRecordedEntry={(entryId) => setDetailEntryId(entryId)}
            onDelete={handleDeleteWishlistItem}
            onCancel={() => {
              setWishlistFormOpen(false);
              setEditingWishlistItem(null);
              setWishlistFocusPicker(false);
            }}
            registerCloseGuard={(guard) => {
              wishlistCloseGuardRef.current = guard;
            }}
          />
        )}

        {/* Already on your shelf dialog for Wishlist "Record it" */}
        <AlreadyOnShelfDialog
          open={wishlistDuplicateModal !== null}
          existingEntry={wishlistDuplicateModal?.existing ?? null}
          onUpdate={handleUpdateExistingFromWishlistDuplicate}
          onRemoveFromWishlist={() => {
            if (!wishlistDuplicateModal) return;
            setConfirmRemoveWishlistDup(wishlistDuplicateModal.item);
          }}
          onCancel={() => setWishlistDuplicateModal(null)}
        />

        {/* Confirmation before deleting only the wishlist item from duplicate dialog */}
        <ConfirmDialog
          open={confirmRemoveWishlistDup !== null}
          title="Remove from wishlist?"
          description={
            confirmRemoveWishlistDup
              ? `Remove "${confirmRemoveWishlistDup.title}" from your wishlist? Your recorded entry will stay untouched.`
              : ''
          }
          confirmLabel="Remove"
          cancelLabel="Cancel"
          destructive
          zIndexClass="z-[75]"
          onCancel={() => setConfirmRemoveWishlistDup(null)}
          onConfirm={() => {
            if (!confirmRemoveWishlistDup) return;
            const targetId = confirmRemoveWishlistDup.id;
            setConfirmRemoveWishlistDup(null);
            setWishlistDuplicateModal(null);
            void deleteWishlistItem(targetId).then(() => {
              setWishlistDetailId(null);
              setWishlistFormOpen(false);
              setEditingWishlistItem(null);
              setWishlistFocusPicker(false);
              showToast('Removed from your wishlist.');
            });
          }}
        />

        {/* Shared manual link / change linked title picker sheet */}
        {linkTarget && (
          <LinkTitleSheet
            key={`${linkTarget.kind}-${linkTarget.item.id}`}
            open
            type={linkTarget.item.type}
            initialTitle={linkTarget.item.title}
            isDark={isDark}
            isOnline={isOnline}
            onClose={() => setLinkTarget(null)}
            onPick={handlePickLinkedTitle}
          />
        )}

        {/* Toast confirmation */}
        <Toast toast={toastState} onDismiss={dismissToast} />
      </div>
    </div>
  );
}
