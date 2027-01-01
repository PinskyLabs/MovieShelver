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
import { useSimulatedDate } from './hooks/useSimulatedDate';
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
import { isLegacyBlockedPosterUrl } from './utils/format';
import {
  buildEntryMatchIndex,
  findMatchesInIndex,
  findSameYearDuplicate,
  isWishlistItemLinked,
  mergeEmptyEntryFields,
  mergeWatchedSeasons,
} from './utils/match';
import { getTypeLabel } from './utils/summary';
import { AlreadyOnShelfDialog } from './components/AlreadyOnShelfDialog';
import { BottomNav } from './components/BottomNav';
import { ConfirmDialog } from './components/ConfirmDialog';
import { EntryDetailSheet } from './components/EntryDetailSheet';
import { FeedbackSheet, type FeedbackMode } from './components/FeedbackSheet';
import { MediaDetailPage } from './components/MediaDetailPage';
import { Toast } from './components/Toast';
import { WishlistDetailView } from './components/WishlistDetailView';
import { WishlistFormPage } from './components/WishlistFormPage';
import { RecordPage, type DuplicateFormChanges } from './pages/RecordPage';
import { SettingsPage, type PosterFixProgress } from './pages/SettingsPage';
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

  // Sheet & full-screen Record / Wishlist form state
  const [detailEntryId, setDetailEntryId] = useState<string | null>(null);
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

  // Toast state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const recordCloseGuardRef = useRef<() => void>(() => setRecordOpen(false));
  const wishlistCloseGuardRef = useRef<() => void>(() => setWishlistFormOpen(false));
  const wishlistDetailCloseGuardRef = useRef<() => void>(() => setWishlistDetailId(null));
  const mediaDetailCloseGuardRef = useRef<() => void>(() => setDetailEntryId(null));
  const settingsCloseGuardRef = useRef<() => void>(() => setSettingsOpen(false));
  const searchClearRefs = useRef<Record<TabKey, () => void>>({
    timeline: () => {},
    current: () => {},
    wishlist: () => {},
  });
  const bgAttemptedRef = useRef<Set<string>>(new Set());
  const metaBackfillAttemptedRef = useRef<Set<string>>(new Set());
  const wishlistBackfillAttemptedRef = useRef<Set<string>>(new Set());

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

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Quietly resolve migrated entries marked needsRefresh or with legacy blocked poster URLs
  useEffect(() => {
    if (!CONFIG.OMDB_API_KEY) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const pending = entries.filter(
      (entry) =>
        entry.type !== 'book' &&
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
  useEffect(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const pending = entries.filter((entry) => {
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
    () =>
      entries.filter((entry) => {
        if (entry.type === 'book') {
          return (!entry.coverId || !entry.coverEditionKey) && entry.title.trim().length > 0;
        }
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

  const entryMatchIndex = useMemo(() => buildEntryMatchIndex(entries), [entries]);
  const activeWishlistMatchedEntry = useMemo(() => {
    if (!activeWishlistDetail) return null;
    return findMatchesInIndex(activeWishlistDetail, entryMatchIndex)[0] ?? null;
  }, [activeWishlistDetail, entryMatchIndex]);

  // Android hardware back button handling:
  // close top-most overlay first -> Feedback sheet -> Settings -> clear active search
  // -> go back from year detail -> return to "This year" -> exit
  useBackButton(() => {
    if (confirmRemoveWishlistDup !== null) {
      setConfirmRemoveWishlistDup(null);
      return true;
    }
    if (wishlistDuplicateModal !== null) {
      setWishlistDuplicateModal(null);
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
      if (
        !entry.externalId.trim() &&
        !entry.imdbId &&
        !entry.olWorkKey &&
        !entry.title.trim()
      ) {
        return false;
      }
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
        if (!details) return false;

        const patch = buildEntryPatchFromDetails(entry, details);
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
    const targets = missingPosterEligible;
    if (targets.length === 0) {
      showToast('No missing posters to fix');
      return;
    }

    let fixedCount = 0;
    let lastBookRequestAt = 0;

    for (let i = 0; i < targets.length; i += 1) {
      const target = targets[i];
      try {
        if (target.type === 'book') {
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
            if (Object.keys(patch).length > 0) {
              await updateEntryFields(target.id, patch);
              if (patch.coverId || patch.coverEditionKey || patch.posterUrl) {
                fixedCount += 1;
              }
            }
          }
        } else {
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
            if (details.posterUrl) fixedCount += 1;
            if (Object.keys(patch).length > 0) {
              await updateEntryFields(target.id, patch);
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
      if (!isWishlistItemLinked(item)) return false;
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
        if (!details) return false;
        const patch = buildWishlistPatchFromDetails(item, details);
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

  const handleExport = async () => {
    try {
      const payload = await exportAllData();
      const mode = await exportBackupFile({
        ...payload,
        settings: { imageVisibility },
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
          !recordOpen &&
          !wishlistFormOpen &&
          !activeMediaDetail &&
          !activeWishlistDetail && (
            <BottomNav activeTab={activeTab} onChange={handleTabChange} />
          )}

        {/* Full-screen Settings page sliding in over Home */}
        {settingsOpen && (
          <SettingsPage
            theme={theme}
            onThemeChange={setTheme}
            imageVisibility={imageVisibility}
            onSetTypeImageVisible={setTypeImageVisible}
            entryCount={entries.length}
            wishlistCount={wishlistItems.length}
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
              recordOpen || wishlistFormOpen || activeWishlistDetail ? 'z-[60]' : 'z-50'
            }
            onClose={() => setDetailEntryId(null)}
            onEdit={handleOpenEdit}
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

        {/* Toast confirmation */}
        <Toast message={toastMessage} />
      </div>
    </div>
  );
}
