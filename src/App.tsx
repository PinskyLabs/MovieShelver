import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { X } from 'lucide-react';
import { getOmdbDetailsByImdbId, parseOmdbImdbId } from './api/providers/omdb';
import {
  lookupOpenLibraryBookCover,
  lookupOpenLibraryPageCount,
  parseOpenLibraryWorkKey,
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
import { TAB_ORDER, useSwipeHint, useTabSwipe } from './hooks/useTabSwipe';
import { useTheme } from './hooks/useTheme';
import type {
  Entry,
  EntryDetails,
  EntryType,
  SortOption,
  TabKey,
  WishlistItem,
} from './types';
import { exportBackupFile, parseBackupFile } from './utils/backup';
import { getEntryYear } from './utils/date';
import { isLegacyBlockedPosterUrl, normalizePosterUrl } from './utils/format';
import {
  buildEntryMatchIndex,
  findMatchesInIndex,
  findSameYearDuplicate,
  isWishlistItemLinked,
  mergeEmptyEntryFields,
  mergeWatchedSeasons,
} from './utils/match';
import {
  buildManualLinkEntryPatch,
  buildManualLinkWishlistPatch,
  buildUnlinkedEntryPatch,
  buildUnlinkedWishlistPatch,
  isSampleItem,
  isTrustedLink,
  isUnresolvedItem,
  recheckLinkedDetails,
  type RecheckProgress,
  type RecheckSummary,
} from './utils/linkState';
import { getTypeLabel } from './utils/summary';
import { AlreadyOnShelfDialog } from './components/AlreadyOnShelfDialog';
import { BottomNav } from './components/BottomNav';
import { ConfirmDialog } from './components/ConfirmDialog';
import { EntryDetailSheet } from './components/EntryDetailSheet';
import { FeedbackSheet, type FeedbackMode } from './components/FeedbackSheet';
import { LinkTitleSheet } from './components/LinkTitleSheet';
import { MediaDetailPage } from './components/MediaDetailPage';
import { TileActionMenu } from './components/TileActionMenu';
import { Toast, type ToastState } from './components/Toast';
import { WishlistDetailView } from './components/WishlistDetailView';
import { WishlistFormPage } from './components/WishlistFormPage';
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

function getVerifiedImdbId(
  item: Pick<Entry | WishlistItem, 'imdbId' | 'externalId' | 'source'>
): string | null {
  return (
    parseOmdbImdbId(item.imdbId) ??
    (item.source === 'omdb' ? parseOmdbImdbId(item.externalId) : null)
  );
}

function getVerifiedWorkKey(
  item: Pick<Entry | WishlistItem, 'olWorkKey' | 'externalId' | 'source'>
): string | null {
  return (
    parseOpenLibraryWorkKey(item.olWorkKey) ??
    (item.source === 'openlibrary' ? parseOpenLibraryWorkKey(item.externalId) : null)
  );
}

function hasValidBookCover(
  item: Pick<Entry | WishlistItem, 'coverId' | 'coverEditionKey' | 'posterUrl'>
): boolean {
  const hasValidCoverId =
    typeof item.coverId === 'number' && Number.isInteger(item.coverId) && item.coverId > 0;
  const hasValidEditionKey = Boolean(
    item.coverEditionKey && /^OL\d+M$/i.test(item.coverEditionKey.trim())
  );
  return hasValidCoverId || hasValidEditionKey || Boolean(normalizePosterUrl(item.posterUrl));
}

function isEligibleForArtworkRepair(
  item: Pick<
    Entry | WishlistItem,
    'id' | 'isSample' | 'linkState' | 'type' | 'imdbId' | 'olWorkKey' | 'externalId' | 'source' | 'posterUrl' | 'coverId' | 'coverEditionKey'
  >
): boolean {
  if (isSampleItem(item) || isUnresolvedItem(item) || item.linkState === 'none') {
    return false;
  }
  if (item.type === 'book') {
    return Boolean(getVerifiedWorkKey(item)) && !hasValidBookCover(item);
  }
  return Boolean(getVerifiedImdbId(item)) && !normalizePosterUrl(item.posterUrl);
}

function buildEntryPatchFromDetails(entry: Entry, details: EntryDetails): Partial<Entry> {
  const patch: Partial<Entry> = {};
  const trusted = isTrustedLink(entry);
  const normalizedIncomingPoster = normalizePosterUrl(details.posterUrl);
  const hasValidExistingPoster = Boolean(normalizePosterUrl(entry.posterUrl));

  if (normalizedIncomingPoster && (!trusted || !hasValidExistingPoster)) {
    patch.posterUrl = normalizedIncomingPoster;
  }
  if (details.releaseYear) patch.releaseYear = details.releaseYear;
  if (details.creator && !entry.creator) patch.creator = details.creator;
  if (details.metaTitle ?? details.title) {
    patch.metaTitle = details.metaTitle ?? details.title;
  }
  if (details.languages && details.languages.length > 0) {
    patch.languages = details.languages;
    if (!entry.watchedLanguage) patch.watchedLanguage = details.languages[0];
  }

  if (entry.type === 'book') {
    if (details.pageCount) patch.pageCount = details.pageCount;
    if (details.description) patch.description = details.description;
    if (details.publisher) patch.publisher = details.publisher;
    if (details.isbn && (!trusted || !entry.isbn)) patch.isbn = details.isbn;
    const hasValidCoverId =
      typeof entry.coverId === 'number' && Number.isInteger(entry.coverId) && entry.coverId > 0;
    if (details.coverId && (!trusted || !hasValidCoverId)) {
      patch.coverId = details.coverId;
    }
    const hasValidEditionKey = Boolean(
      entry.coverEditionKey && /^OL\d+M$/i.test(entry.coverEditionKey.trim())
    );
    if (details.coverEditionKey && (!trusted || !hasValidEditionKey)) {
      patch.coverEditionKey = details.coverEditionKey;
    }
    if (details.subjects && details.subjects.length > 0) {
      patch.subjects = details.subjects.slice(0, 5);
    }
    if (details.olRating) patch.olRating = details.olRating;
    if (details.olRatingCount) patch.olRatingCount = details.olRatingCount;
    if (details.authors && details.authors.length > 0) patch.authors = details.authors;
    if (details.olWorkKey && !entry.olWorkKey) patch.olWorkKey = details.olWorkKey;
  } else {
    if (details.runtimeMinutes) patch.runtimeMinutes = details.runtimeMinutes;
    if (entry.type === 'tv') {
      if (details.totalSeasons) patch.totalSeasons = details.totalSeasons;
      if (details.totalEpisodes) patch.totalEpisodes = details.totalEpisodes;
    }
    if (details.imdbId && !entry.imdbId) {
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
  const trusted = isTrustedLink(item);
  const normalizedIncomingPoster = normalizePosterUrl(details.posterUrl);
  const hasValidExistingPoster = Boolean(normalizePosterUrl(item.posterUrl));

  if (normalizedIncomingPoster && (!trusted || !hasValidExistingPoster)) {
    patch.posterUrl = normalizedIncomingPoster;
  }
  if (details.releaseYear) patch.releaseYear = details.releaseYear;
  if (details.creator && !item.creator) patch.creator = details.creator;
  if (details.metaTitle ?? details.title) {
    patch.metaTitle = details.metaTitle ?? details.title;
  }
  if (details.languages && details.languages.length > 0) patch.languages = details.languages;

  if (item.type === 'book') {
    if (details.pageCount) patch.pageCount = details.pageCount;
    if (details.description) patch.description = details.description;
    if (details.publisher) patch.publisher = details.publisher;
    if (details.isbn && (!trusted || !item.isbn)) patch.isbn = details.isbn;
    const hasValidCoverId =
      typeof item.coverId === 'number' && Number.isInteger(item.coverId) && item.coverId > 0;
    if (details.coverId && (!trusted || !hasValidCoverId)) {
      patch.coverId = details.coverId;
    }
    const hasValidEditionKey = Boolean(
      item.coverEditionKey && /^OL\d+M$/i.test(item.coverEditionKey.trim())
    );
    if (details.coverEditionKey && (!trusted || !hasValidEditionKey)) {
      patch.coverEditionKey = details.coverEditionKey;
    }
    if (details.subjects && details.subjects.length > 0) {
      patch.subjects = details.subjects.slice(0, 5);
    }
    if (details.olRating) patch.olRating = details.olRating;
    if (details.olRatingCount) patch.olRatingCount = details.olRatingCount;
    if (details.authors && details.authors.length > 0) patch.authors = details.authors;
    if (details.olWorkKey && !item.olWorkKey) patch.olWorkKey = details.olWorkKey;
  } else {
    if (details.runtimeMinutes) patch.runtimeMinutes = details.runtimeMinutes;
    if (item.type === 'tv') {
      if (details.totalSeasons) patch.totalSeasons = details.totalSeasons;
      if (details.totalEpisodes) patch.totalEpisodes = details.totalEpisodes;
    }
    if (details.imdbId && !item.imdbId) {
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
  const { swipeHintDismissed, dismissSwipeHint } = useSwipeHint();
  const {
    todayISO,
    currentYear,
    simulatedDate,
    isSimulated,
    setSimulatedDate,
  } = useSimulatedDate();
  const isOnline = useOnlineStatus();

  const [activeTab, setActiveTab] = useState<TabKey>('current');
  const [tabTransition, setTabTransition] = useState<{
    from: TabKey;
    to: TabKey;
    direction: 'to-right' | 'to-left';
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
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
  const [lastRecheckSummary, setLastRecheckSummary] = useState<string | null>(null);
  const [menuEntryId, setMenuEntryId] = useState<string | null>(null);
  const [pendingDeleteEntry, setPendingDeleteEntry] = useState<Entry | null>(null);

  // Toast & tab transition state
  const [toastState, setToastState] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const tabTransitionTimerRef = useRef<number | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const recordCloseGuardRef = useRef<() => void>(() => setRecordOpen(false));
  const wishlistCloseGuardRef = useRef<() => void>(() => setWishlistFormOpen(false));
  const wishlistDetailCloseGuardRef = useRef<() => void>(() => setWishlistDetailId(null));
  const mediaDetailCloseGuardRef = useRef<() => void>(() => setDetailEntryId(null));
  const settingsCloseGuardRef = useRef<() => void>(() => setSettingsOpen(false));
  const shareCardCloseGuardRef = useRef<() => void>(() => setShareCardEntryId(null));
  const searchClearRefs = useRef<Record<TabKey, () => void>>({
    timeline: () => {},
    current: () => {},
    wishlist: () => {},
  });
  const tabScrollTopsRef = useRef<Partial<Record<TabKey, number>>>({});
  const bgAttemptedRef = useRef<Set<string>>(new Set());
  const metaBackfillAttemptedRef = useRef<Set<string>>(new Set());
  const wishlistBackfillAttemptedRef = useRef<Set<string>>(new Set());
  const silentRecheckStartedRef = useRef(false);

  // Hide Capacitor splash screen once React has mounted
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      void SplashScreen.hide().catch(() => {});
    }
  }, []);

  // Reactive IndexedDB queries
  const entries = useLiveQuery(() => db.entries.toArray(), [], [] as Entry[]);
  const yearNotes = useLiveQuery(() => db.yearNotes.toArray(), [], []);
  const wishlistItems = useLiveQuery(() => db.wishlist.toArray(), [], [] as WishlistItem[]);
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
      if (tabTransitionTimerRef.current !== null) {
        window.clearTimeout(tabTransitionTimerRef.current);
      }
    };
  }, []);

  // Run one-time silent link re-check after update (gated by localStorage flag)
  useEffect(() => {
    if (silentRecheckStartedRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      if (window.localStorage.getItem(CONFIG.LINK_RECHECK_DONE_STORAGE_KEY)) return;
    } catch {
      return;
    }
    if (entries.length === 0 && wishlistItems.length === 0) return;

    silentRecheckStartedRef.current = true;
    const controller = new AbortController();

    void recheckLinkedDetails({ signal: controller.signal })
      .then((summary) => {
        if (controller.signal.aborted) return;
        setLastRecheckSummary(summary.summaryText);
        try {
          window.localStorage.setItem(CONFIG.LINK_RECHECK_DONE_STORAGE_KEY, '1');
        } catch {
          // Ignore storage quota errors
        }
      })
      .catch(() => {
        silentRecheckStartedRef.current = false;
      });

    return () => {
      controller.abort();
    };
  }, [entries.length, wishlistItems.length, isOnline]);

  // Quietly resolve migrated entries marked needsRefresh or with legacy blocked poster URLs
  // ONLY when they already have a verified imdbId — never search by title or alter linkState.
  useEffect(() => {
    if (!CONFIG.OMDB_API_KEY) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const pending = entries.filter(
      (entry) =>
        entry.type !== 'book' &&
        !isSampleItem(entry) &&
        !isUnresolvedItem(entry) &&
        entry.linkState !== 'none' &&
        !isTrustedLink(entry) &&
        Boolean(getVerifiedImdbId(entry)) &&
        !bgAttemptedRef.current.has(entry.id) &&
        (entry.needsRefresh === true || isLegacyBlockedPosterUrl(entry.posterUrl))
    );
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
        const verifiedImdbId = getVerifiedImdbId(target);
        if (!verifiedImdbId) continue;
        try {
          const details = await getOmdbDetailsByImdbId(verifiedImdbId);
          if (cancelled) return;
          if (details) {
            const patch = buildEntryPatchFromDetails(target, details);
            patch.needsRefresh = undefined;
            await updateEntryFields(target.id, patch);
          } else {
            await updateEntryFields(target.id, { needsRefresh: undefined });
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
  // Only ever runs by exact imdbId / olWorkKey — never searches by title.
  useEffect(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const pending = entries.filter((entry) => {
      if (isSampleItem(entry) || isUnresolvedItem(entry)) return false;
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
      if (isSampleItem(item) || isUnresolvedItem(item) || item.linkState === 'none') return false;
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

  const currentYearEntries = useMemo(
    () => entries.filter((entry) => getEntryYear(entry.consumedAt) === currentYear),
    [entries, currentYear]
  );

  const missingPosterEligible = useMemo(
    () => entries.filter((entry) => isEligibleForArtworkRepair(entry)),
    [entries]
  );

  const missingWishlistPosterEligible = useMemo(
    () => wishlistItems.filter((item) => isEligibleForArtworkRepair(item)),
    [wishlistItems]
  );

  const totalMissingPosterEligibleCount =
    missingPosterEligible.length + missingWishlistPosterEligible.length;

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

  const activeMenuEntry = useMemo(() => {
    if (!menuEntryId) return null;
    return entries.find((entry) => entry.id === menuEntryId) ?? null;
  }, [entries, menuEntryId]);

  // Android hardware back button handling:
  // close top-most overlay first -> Share card -> Feedback sheet -> Settings -> clear active search
  // -> go back from year detail -> return to "This year" -> exit
  useBackButton(() => {
    if (pendingDeleteEntry !== null) {
      setPendingDeleteEntry(null);
      return true;
    }
    if (menuEntryId !== null) {
      setMenuEntryId(null);
      return true;
    }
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

  const switchToTab = useCallback(
    (nextTab: TabKey, fromSwipe = false) => {
      if (fromSwipe) {
        dismissSwipeHint();
      }
      setMenuEntryId(null);
      if (nextTab === activeTab) return;

      const prevIndex = TAB_ORDER.indexOf(activeTab);
      const nextIndex = TAB_ORDER.indexOf(nextTab);
      const direction: 'to-right' | 'to-left' = nextIndex > prevIndex ? 'to-right' : 'to-left';
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (tabTransitionTimerRef.current !== null) {
        window.clearTimeout(tabTransitionTimerRef.current);
        tabTransitionTimerRef.current = null;
      }

      const leavingTimelineDetail = activeTab === 'timeline' && nextTab !== 'timeline';
      setActiveTab(nextTab);

      if (prefersReducedMotion) {
        setTabTransition(null);
        if (leavingTimelineDetail) {
          setTimelineDetail(null);
        }
        return;
      }

      setTabTransition({ from: activeTab, to: nextTab, direction });
      tabTransitionTimerRef.current = window.setTimeout(() => {
        setTabTransition(null);
        tabTransitionTimerRef.current = null;
        if (leavingTimelineDetail) {
          setTimelineDetail(null);
        }
      }, 230);
    },
    [activeTab, dismissSwipeHint]
  );

  const isTabSwipeBlocked =
    settingsOpen ||
    recordOpen ||
    wishlistFormOpen ||
    Boolean(activeMediaDetail) ||
    Boolean(activeWishlistDetail) ||
    Boolean(activeBookDetail) ||
    Boolean(activeShareCardEntry) ||
    feedbackMode !== null ||
    linkTarget !== null ||
    wishlistDuplicateModal !== null ||
    confirmRemoveWishlistDup !== null ||
    menuEntryId !== null ||
    pendingDeleteEntry !== null ||
    timelineDetail !== null ||
    Boolean(toastState?.actionLabel && toastState?.onAction);

  useTabSwipe({
    containerRef: mainRef,
    activeTab,
    blocked: isTabSwipeBlocked,
    onSwipeTab: (nextTab) => switchToTab(nextTab, true),
  });

  const handleTabChange = (nextTab: TabKey) => {
    switchToTab(nextTab, false);
  };

  const getTabPanelProps = (tab: TabKey) => {
    const isActive = activeTab === tab;
    const isOutgoing = tabTransition?.from === tab;
    const isIncoming = tabTransition?.to === tab;

    let animClass = '';
    if (tabTransition) {
      if (isIncoming) {
        animClass =
          tabTransition.direction === 'to-right'
            ? 'animate-tab-in-from-right'
            : 'animate-tab-in-from-left';
      } else if (isOutgoing) {
        animClass =
          tabTransition.direction === 'to-right'
            ? 'animate-tab-out-to-left'
            : 'animate-tab-out-to-right';
      }
    }

    const visibilityClass = isActive
      ? 'z-10'
      : isOutgoing
        ? 'z-0 pointer-events-none'
        : 'invisible pointer-events-none z-0';

    return {
      isActive,
      className: `absolute inset-0 flex min-h-0 flex-col bg-canvas dark:bg-canvas-dark ${visibilityClass} ${animClass}`,
    };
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
      if (!manual && (isUnresolvedItem(entry) || entry.linkState === 'none')) return false;
      const verifiedId =
        entry.type === 'book' ? getVerifiedWorkKey(entry) : getVerifiedImdbId(entry);
      if (!manual && !verifiedId) {
        return false;
      }
      if (
        !entry.externalId.trim() &&
        !entry.imdbId &&
        !entry.olWorkKey &&
        !entry.title.trim()
      ) {
        return false;
      }
      const hasExactId =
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
          if (!hasExactId && !isTrustedLink(entry)) {
            await updateEntryFields(entry.id, { linkState: 'unresolved' });
          }
          return false;
        }

        const patch = buildEntryPatchFromDetails(entry, details);
        if (!isTrustedLink(entry)) {
          patch.linkState = 'auto';
        }
        if (entry.needsRefresh) patch.needsRefresh = undefined;
        if (Object.keys(patch).length > 0) {
          await updateEntryFields(entry.id, patch);
          return true;
        }
        return false;
      } catch {
        return false;
      }
    },
    []
  );

  const handleFixMissingPosters = async (
    onProgress: (progress: PosterFixProgress) => void
  ): Promise<void> => {
    type RepairTarget =
      | { kind: 'entry'; item: Entry }
      | { kind: 'wishlist'; item: WishlistItem };

    const targets: RepairTarget[] = [
      ...missingPosterEligible.map((item): RepairTarget => ({ kind: 'entry', item })),
      ...missingWishlistPosterEligible.map((item): RepairTarget => ({ kind: 'wishlist', item })),
    ];

    if (targets.length === 0) {
      showToast('No linked entries are missing artwork');
      return;
    }

    let fixedCount = 0;
    let lastRequestAt = 0;

    const waitRateLimit = async () => {
      const elapsed = Date.now() - lastRequestAt;
      if (lastRequestAt > 0 && elapsed < 1000) {
        await new Promise((resolve) => window.setTimeout(resolve, 1000 - elapsed));
      }
      lastRequestAt = Date.now();
    };

    for (let i = 0; i < targets.length; i += 1) {
      const target = targets[i];
      const item = target.item;
      try {
        if (item.type === 'book') {
          const olWorkKey = getVerifiedWorkKey(item);
          if (!olWorkKey) {
            onProgress({ done: i + 1, total: targets.length, currentTitle: item.title });
            continue;
          }
          await waitRateLimit();
          // Fetch strictly by existing verified olWorkKey — never by title search
          const lookup = await lookupOpenLibraryBookCover({
            olWorkKey,
            title: item.title,
            bypassCache: true,
          });
          if (lookup) {
            const hasValidCoverId =
              typeof item.coverId === 'number' && Number.isInteger(item.coverId) && item.coverId > 0;
            const hasValidEditionKey = Boolean(
              item.coverEditionKey && /^OL\d+M$/i.test(item.coverEditionKey.trim())
            );
            const hasValidPoster = Boolean(normalizePosterUrl(item.posterUrl));

            const artworkPatch: Partial<Entry> & Partial<WishlistItem> = {};
            if (!hasValidCoverId && lookup.coverId) {
              artworkPatch.coverId = lookup.coverId;
            }
            if (!hasValidEditionKey && lookup.coverEditionKey) {
              artworkPatch.coverEditionKey = lookup.coverEditionKey;
            }
            if (!item.isbn && lookup.isbn) {
              artworkPatch.isbn = lookup.isbn;
            }
            const normalizedPoster = normalizePosterUrl(lookup.posterUrl);
            if (!hasValidPoster && normalizedPoster) {
              artworkPatch.posterUrl = normalizedPoster;
            }

            if (Object.keys(artworkPatch).length > 0) {
              if (target.kind === 'entry') {
                await updateEntryFields(item.id, artworkPatch);
              } else {
                await updateWishlistItemFields(item.id, artworkPatch);
              }
              if (artworkPatch.coverId || artworkPatch.coverEditionKey || artworkPatch.posterUrl) {
                fixedCount += 1;
              }
            }
          }
        } else {
          const imdbId = getVerifiedImdbId(item);
          if (!imdbId || !CONFIG.OMDB_API_KEY) {
            onProgress({ done: i + 1, total: targets.length, currentTitle: item.title });
            continue;
          }
          await waitRateLimit();
          // Fetch strictly by existing verified imdbId — never by title search
          const details = await getOmdbDetailsByImdbId(imdbId, undefined, { bypassCache: true });
          const normalizedPoster = normalizePosterUrl(details?.posterUrl);
          if (normalizedPoster && !normalizePosterUrl(item.posterUrl)) {
            if (target.kind === 'entry') {
              await updateEntryFields(item.id, { posterUrl: normalizedPoster });
            } else {
              await updateWishlistItemFields(item.id, { posterUrl: normalizedPoster });
            }
            fixedCount += 1;
          }
        }
      } catch {
        // Keep processing remaining items without modifying linkState or user fields
      }
      onProgress({ done: i + 1, total: targets.length, currentTitle: item.title });
    }

    showToast(
      fixedCount > 0
        ? `Updated ${fixedCount} of ${targets.length} covers & posters`
        : 'No new covers or posters found'
    );
  };

  const handleRecheckLinkedDetails = async (
    onProgress: (progress: RecheckProgress) => void
  ): Promise<RecheckSummary> => {
    const summary = await recheckLinkedDetails({ onProgress });
    setLastRecheckSummary(summary.summaryText);
    try {
      window.localStorage.setItem(CONFIG.LINK_RECHECK_DONE_STORAGE_KEY, '1');
    } catch {
      // Ignore storage quota errors
    }
    showToast(summary.summaryText);
    return summary;
  };

  const handleDeleteEntry = async (id: string) => {
    await deleteEntry(id);
    setDetailEntryId(null);
    showToast('Entry removed');
  };

  const handleOpenEntryMenu = useCallback((entry: Entry) => {
    setMenuEntryId(entry.id);
  }, []);

  const handleCloseEntryMenu = useCallback(() => {
    setMenuEntryId(null);
  }, []);

  const handleToggleEntryRewatchable = useCallback(
    async (entry: Entry) => {
      const nextValue = !entry.rewatchable;
      setMenuEntryId(null);
      try {
        await updateEntryFields(entry.id, { rewatchable: nextValue });
        showToast(nextValue ? 'Marked as rewatchable' : 'Removed rewatchable');
      } catch {
        showToast('Could not update entry');
      }
    },
    [showToast]
  );

  const handleEditFromMenu = useCallback((entry: Entry) => {
    setMenuEntryId(null);
    handleOpenEdit(entry);
  }, []);

  const handleRequestMenuDelete = useCallback((entry: Entry) => {
    setMenuEntryId(null);
    setPendingDeleteEntry(entry);
  }, []);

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
      if (!manual && (isUnresolvedItem(item) || item.linkState === 'none')) return false;
      if (!isWishlistItemLinked(item)) return false;
      const hasExactId =
        item.type === 'book'
          ? Boolean(getVerifiedWorkKey(item))
          : Boolean(getVerifiedImdbId(item));
      if (!manual && !hasExactId) return false;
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
          if (!hasExactId && !isTrustedLink(item)) {
            await updateWishlistItemFields(item.id, { linkState: 'unresolved' });
          }
          return false;
        }
        const patch = buildWishlistPatchFromDetails(item, details);
        if (!isTrustedLink(item)) {
          patch.linkState = 'auto';
        }
        if (Object.keys(patch).length > 0) {
          await updateWishlistItemFields(item.id, patch);
          return true;
        }
        return false;
      } catch {
        return false;
      }
    },
    []
  );

  const handleUnlinkEntry = useCallback(
    async (entry: Entry) => {
      await updateEntryFields(entry.id, buildUnlinkedEntryPatch());
      showToast('Title unlinked');
    },
    [showToast]
  );

  const handleUnlinkWishlistItem = useCallback(
    async (item: WishlistItem) => {
      await updateWishlistItemFields(item.id, buildUnlinkedWishlistPatch());
      showToast('Title unlinked');
    },
    [showToast]
  );

  const handleExport = async () => {
    try {
      const payload = await exportAllData();
      const mode = await exportBackupFile({
        ...payload,
        settings: {
          imageVisibility,
          showWishlistCount,
        },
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
    showToast('All data deleted');
  };

  return (
    <div className="h-dvh w-full overflow-hidden bg-[#EDEAE2] dark:bg-[#0B0A09]">
      {/* Centered phone-width container for desktop preview */}
      <div
        className="relative mx-auto flex h-dvh w-full flex-col overflow-hidden bg-canvas text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_12px_48px_rgba(0,0,0,0.08)] dark:bg-canvas-dark dark:text-ink-dark dark:shadow-[0_0_0_1px_rgba(255,255,255,0.04),0_12px_48px_rgba(0,0,0,0.5)] max-[520px]:shadow-none"
        style={{ maxWidth: `${CONFIG.MAX_APP_WIDTH_PX}px` }}
      >
        <main
          ref={mainRef}
          className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
          style={{ touchAction: 'pan-y' }}
        >
          {/* Timeline tab (kept mounted) */}
          {(() => {
            const panel = getTabPanelProps('timeline');
            const timelineListVisible = panel.isActive && timelineDetail === null;
            return (
              <div
                aria-hidden={!panel.isActive}
                ref={(node) => {
                  if (node) node.inert = !panel.isActive;
                }}
                className={panel.className}
              >
                <div
                  aria-hidden={!timelineListVisible}
                  ref={(node) => {
                    if (node) node.inert = !timelineListVisible;
                  }}
                  className="flex min-h-0 flex-1 flex-col"
                >
                  <TimelinePage
                    currentYear={currentYear}
                    entries={entries}
                    yearNotes={yearNotes}
                    isDark={isDark}
                    imageVisibility={imageVisibility}
                    onSaveYearNote={handleSaveYearNote}
                    onOpenYearCategory={(year, type) => setTimelineDetail({ year, type })}
                    onSelectEntry={(entry) => setDetailEntryId(entry.id)}
                    onLongPressEntry={handleOpenEntryMenu}
                    activeMenuEntryId={menuEntryId}
                    searchQuery={searchQueries.timeline}
                    onSearchQueryChange={(next) => setTabSearchQuery('timeline', next)}
                    registerSearchClear={(fn) => {
                      searchClearRefs.current.timeline = fn;
                    }}
                    initialScrollTop={tabScrollTopsRef.current.timeline}
                    onScrollTopChange={(top) => {
                      tabScrollTopsRef.current.timeline = top;
                    }}
                  />
                </div>

                {timelineDetail !== null && (
                  <div className="absolute inset-0 z-10 flex min-h-0 flex-col bg-canvas dark:bg-canvas-dark">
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
                      onLongPressEntry={handleOpenEntryMenu}
                      activeMenuEntryId={menuEntryId}
                    />
                  </div>
                )}
              </div>
            );
          })()}

          {/* This year tab (kept mounted) */}
          {(() => {
            const panel = getTabPanelProps('current');
            return (
              <div
                aria-hidden={!panel.isActive}
                ref={(node) => {
                  if (node) node.inert = !panel.isActive;
                }}
                className={panel.className}
              >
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
                  onLongPressEntry={handleOpenEntryMenu}
                  activeMenuEntryId={menuEntryId}
                  onAddNew={handleOpenAdd}
                  onOpenSettings={() => setSettingsOpen(true)}
                  isSimulatedDate={isSimulated}
                  searchQuery={searchQueries.current}
                  onSearchQueryChange={(next) => setTabSearchQuery('current', next)}
                  registerSearchClear={(fn) => {
                    searchClearRefs.current.current = fn;
                  }}
                  initialScrollTop={tabScrollTopsRef.current.current}
                  onScrollTopChange={(top) => {
                    tabScrollTopsRef.current.current = top;
                  }}
                />
              </div>
            );
          })()}

          {/* Wishlist tab (kept mounted) */}
          {(() => {
            const panel = getTabPanelProps('wishlist');
            return (
              <div
                aria-hidden={!panel.isActive}
                ref={(node) => {
                  if (node) node.inert = !panel.isActive;
                }}
                className={panel.className}
              >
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
                  initialScrollTop={tabScrollTopsRef.current.wishlist}
                  onScrollTopChange={(top) => {
                    tabScrollTopsRef.current.wishlist = top;
                  }}
                />
              </div>
            );
          })()}

          {/* One-time dismissible tip for tab swiping */}
          {!swipeHintDismissed && !isTabSwipeBlocked && (
            <div
              role="status"
              data-no-tab-swipe="true"
              className="animate-fade-in absolute left-1/2 z-30 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-full border border-hairline bg-surface/95 py-2 pl-4 pr-2 text-[13px] font-medium text-ink shadow-[0_6px_20px_rgba(31,29,26,0.14)] backdrop-blur-sm dark:border-hairline-dark dark:bg-surface-dark/95 dark:text-ink-dark dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
              style={{ bottom: 'calc(var(--fab-gap) + var(--fab-height) + 12px)' }}
            >
              <button
                type="button"
                onClick={dismissSwipeHint}
                className="truncate text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:focus-visible:outline-accent-dark"
              >
                Tip: swipe left or right to switch tabs
              </button>
              <button
                type="button"
                onClick={dismissSwipeHint}
                aria-label="Dismiss tip"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
              </button>
            </div>
          )}
        </main>

        {/* Bottom navigation bar */}
        {!settingsOpen &&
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
            missingPosterEligibleCount={totalMissingPosterEligibleCount}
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
            lastRecheckSummary={lastRecheckSummary}
            onDeleteAll={handleDeleteAll}
            onBack={() => setSettingsOpen(false)}
            onOpenFeedback={(mode) => setFeedbackMode(mode)}
            registerCloseGuard={(guard) => {
              settingsCloseGuardRef.current = guard;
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
          zIndexClass={recordOpen || wishlistFormOpen || activeWishlistDetail ? 'z-[60]' : 'z-50'}
          onClose={() => setDetailEntryId(null)}
          onEdit={handleOpenEdit}
          onShareCard={(entry) => setShareCardEntryId(entry.id)}
          onDelete={(id) => void handleDeleteEntry(id)}
          onChangeLink={(entry) => setLinkTarget({ kind: 'entry', item: entry })}
          onUnlink={(entry) => void handleUnlinkEntry(entry)}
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
              recordOpen || wishlistFormOpen || activeWishlistDetail ? 'z-[60]' : 'z-50'
            }
            onClose={() => setDetailEntryId(null)}
            onEdit={handleOpenEdit}
            onShareCard={(entry) => setShareCardEntryId(entry.id)}
            onDelete={(id) => void handleDeleteEntry(id)}
            onChangeLink={(entry) => setLinkTarget({ kind: 'entry', item: entry })}
            onUnlink={(entry) => void handleUnlinkEntry(entry)}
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
            onClose={() => setWishlistDetailId(null)}
            onRecordIt={(item) => void startRecordFromWishlist(item)}
            onViewRecordedEntry={(entryId) => setDetailEntryId(entryId)}
            onEdit={handleOpenEditWishlist}
            onDelete={(id) => void handleDeleteWishlistItem(id)}
            onChangeLink={(item) => setLinkTarget({ kind: 'wishlist', item })}
            onUnlink={(item) => void handleUnlinkWishlistItem(item)}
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

        {/* Manual link picker sheet */}
        <LinkTitleSheet
          open={linkTarget !== null}
          type={linkTarget?.item.type ?? 'movie'}
          initialTitle={linkTarget?.item.title ?? ''}
          isDark={isDark}
          isOnline={isOnline}
          onClose={() => setLinkTarget(null)}
          onSelectLinkedDetails={async (details, pickedTitle) => {
            if (!linkTarget) return;
            if (linkTarget.kind === 'entry') {
              const patch = buildManualLinkEntryPatch(linkTarget.item, details, pickedTitle);
              patch.isSample = undefined;
              await updateEntryFields(linkTarget.item.id, patch);
            } else {
              const patch = buildManualLinkWishlistPatch(linkTarget.item, details, pickedTitle);
              patch.isSample = undefined;
              await updateWishlistItemFields(linkTarget.item.id, patch);
            }
            showToast('Linked title updated');
          }}
        />

        {/* Long-press action menu for recorded entry tiles (positioned above the visible bottom bar) */}
        <TileActionMenu
          entry={activeMenuEntry}
          isDark={isDark}
          hideImage={activeMenuEntry ? !imageVisibility[activeMenuEntry.type] : false}
          onClose={handleCloseEntryMenu}
          onToggleRewatchable={(entry) => void handleToggleEntryRewatchable(entry)}
          onEdit={handleEditFromMenu}
          onDelete={handleRequestMenuDelete}
        />

        {/* Confirmation dialog for Delete action from tile long-press menu */}
        <ConfirmDialog
          open={pendingDeleteEntry !== null}
          title="Delete this entry?"
          description={
            pendingDeleteEntry
              ? `Remove "${pendingDeleteEntry.title}" from your shelf? This cannot be undone.`
              : ''
          }
          confirmLabel="Delete"
          cancelLabel="Cancel"
          destructive
          zIndexClass="z-[75]"
          onCancel={() => setPendingDeleteEntry(null)}
          onConfirm={() => {
            if (!pendingDeleteEntry) return;
            const targetId = pendingDeleteEntry.id;
            setPendingDeleteEntry(null);
            void deleteEntry(targetId).then(() => {
              if (detailEntryId === targetId) setDetailEntryId(null);
              showToast('Deleted');
            });
          }}
        />

        {/* Toast confirmation */}
        <Toast toast={toastState} onDismiss={dismissToast} />
      </div>
    </div>
  );
}
