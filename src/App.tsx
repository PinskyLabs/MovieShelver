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
  clearAllData,
  db,
  deleteEntry,
  exportAllData,
  getCachedOmdbDetails,
  importBackupData,
  saveEntry,
  saveYearNote,
  updateEntryFields,
} from './db';
import { buildSampleEntries } from './data/sampleData';
import { useBackButton } from './hooks/useBackButton';
import { useImageVisibility } from './hooks/useImageVisibility';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useSimulatedDate } from './hooks/useSimulatedDate';
import { useTheme } from './hooks/useTheme';
import type { Entry, EntryDetails, EntryType, SortOption, TabKey } from './types';
import { exportBackupFile, parseBackupFile } from './utils/backup';
import { getEntryYear } from './utils/date';
import { isLegacyBlockedPosterUrl } from './utils/format';
import { getTypeLabel } from './utils/summary';
import { BottomNav } from './components/BottomNav';
import { EntryDetailSheet } from './components/EntryDetailSheet';
import { MediaDetailPage } from './components/MediaDetailPage';
import { Toast } from './components/Toast';
import { RecordPage } from './pages/RecordPage';
import { SettingsPage, type PosterFixProgress } from './pages/SettingsPage';
import { ThisYearPage } from './pages/ThisYearPage';
import { TimelinePage } from './pages/TimelinePage';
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
  const [selectedType, setSelectedType] = useState<EntryType>('movie');
  const [homeSort, setHomeSort] = useState<SortOption>('recent');
  const [yearDetailSort, setYearDetailSort] = useState<SortOption>('rating');
  const [timelineDetail, setTimelineDetail] = useState<YearCategorySelection | null>(null);

  // Sheet & full-screen Record page state
  const [detailEntryId, setDetailEntryId] = useState<string | null>(null);
  const [recordOpen, setRecordOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);

  // Toast state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const recordCloseGuardRef = useRef<() => void>(() => setRecordOpen(false));
  const mediaDetailCloseGuardRef = useRef<() => void>(() => setDetailEntryId(null));
  const bgAttemptedRef = useRef<Set<string>>(new Set());
  const metaBackfillAttemptedRef = useRef<Set<string>>(new Set());

  // Hide Capacitor splash screen once React has mounted
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      void SplashScreen.hide().catch(() => {});
    }
  }, []);

  // Reactive IndexedDB queries
  const entries = useLiveQuery(() => db.entries.toArray(), [], [] as Entry[]);
  const yearNotes = useLiveQuery(() => db.yearNotes.toArray(), [], []);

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

  // Android hardware back button handling:
  // close sheet/page first -> go back from year detail -> return to "This year" -> exit
  useBackButton(() => {
    if (recordOpen) {
      recordCloseGuardRef.current();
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
    if (activeTab === 'timeline' && timelineDetail !== null) {
      setTimelineDetail(null);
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

  const handleOpenAdd = () => {
    setEditingEntry(null);
    setRecordOpen(true);
  };

  const handleOpenEdit = (entry: Entry) => {
    setDetailEntryId(null);
    setEditingEntry(entry);
    setRecordOpen(true);
  };

  const handleSaveEntry = async (entry: Entry, isEdit: boolean) => {
    await saveEntry(entry);
    setRecordOpen(false);
    setEditingEntry(null);

    const entryYear = getEntryYear(entry.consumedAt);
    if (!isEdit && entryYear === currentYear) {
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
      if (summary.entriesAdded === 0 && summary.notesImported === 0) {
        showToast(
          summary.entriesSkipped > 0
            ? `Nothing new (${summary.entriesSkipped} skipped)`
            : 'No entries found in backup'
        );
        return;
      }
      const skipPart =
        summary.entriesSkipped > 0 ? `, ${summary.entriesSkipped} skipped` : '';
      showToast(`Imported ${summary.entriesAdded} entries${skipPart}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not import backup';
      showToast(message);
    }
  };

  const handleLoadSampleData = async () => {
    const samples = buildSampleEntries(currentYear);
    const added = await addSampleEntries(samples);
    showToast(added > 0 ? `Loaded ${added} sample entries` : 'Sample data is already loaded');
  };

  const handleDeleteAll = async () => {
    await clearAllData();
    setDetailEntryId(null);
    setTimelineDetail(null);
    bgAttemptedRef.current.clear();
    metaBackfillAttemptedRef.current.clear();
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
              isSimulatedDate={isSimulated}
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

          {activeTab === 'settings' && (
            <SettingsPage
              theme={theme}
              onThemeChange={setTheme}
              imageVisibility={imageVisibility}
              onSetTypeImageVisible={setTypeImageVisible}
              entryCount={entries.length}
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
            />
          )}
        </main>

        {/* Bottom navigation bar */}
        {!recordOpen && !activeMediaDetail && (
          <BottomNav activeTab={activeTab} onChange={handleTabChange} />
        )}

        {/* Book detail bottom sheet (unchanged layout) */}
        <EntryDetailSheet
          entry={activeBookDetail}
          isDark={isDark}
          hideImage={activeBookDetail ? !imageVisibility[activeBookDetail.type] : false}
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

        {/* Full-screen Record / Edit page */}
        {recordOpen && (
          <RecordPage
            initialType={selectedType}
            editingEntry={editingEntry}
            todayISO={todayISO}
            isDark={isDark}
            isOnline={isOnline}
            onSave={handleSaveEntry}
            onCancel={() => {
              setRecordOpen(false);
              setEditingEntry(null);
            }}
            registerCloseGuard={(guard) => {
              recordCloseGuardRef.current = guard;
            }}
          />
        )}

        {/* Toast confirmation */}
        <Toast message={toastMessage} />
      </div>
    </div>
  );
}
