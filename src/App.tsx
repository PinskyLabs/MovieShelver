import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { fetchEntryDetails } from './api/suggestions';
import { CONFIG } from './config';
import {
  addSampleEntries,
  clearAllData,
  db,
  deleteEntry,
  exportAllData,
  importBackupData,
  saveEntry,
  saveYearNote,
  updateEntryFields,
} from './db';
import { buildSampleEntries } from './data/sampleData';
import { useBackButton } from './hooks/useBackButton';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useSimulatedDate } from './hooks/useSimulatedDate';
import { useTheme } from './hooks/useTheme';
import type { Entry, EntryType, SortOption, TabKey } from './types';
import { exportBackupFile, parseBackupFile } from './utils/backup';
import { getEntryYear } from './utils/date';
import { getTypeLabel } from './utils/summary';
import { BottomNav } from './components/BottomNav';
import { EntryDetailSheet } from './components/EntryDetailSheet';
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

export default function App() {
  const { theme, setTheme, isDark } = useTheme();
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

  const currentYearEntries = useMemo(
    () => entries.filter((entry) => getEntryYear(entry.consumedAt) === currentYear),
    [entries, currentYear]
  );

  const missingPosterEligible = useMemo(
    () => entries.filter((entry) => !entry.posterUrl && entry.externalId.trim().length > 0),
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

  // Android hardware back button handling:
  // close sheet/page first -> go back from year detail -> return to "This year" -> exit
  useBackButton(() => {
    if (recordOpen) {
      recordCloseGuardRef.current();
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
    async (entry: Entry): Promise<boolean> => {
      if (!entry.externalId.trim()) return false;
      try {
        const details = await fetchEntryDetails(
          entry.type,
          entry.externalId,
          entry.title,
          undefined,
          entry.releaseYear
        );
        if (!details) return false;

        const patch: Partial<Entry> = {};
        if (details.posterUrl) patch.posterUrl = details.posterUrl;
        if (details.releaseYear) patch.releaseYear = details.releaseYear;
        if (details.creator && !entry.creator) patch.creator = details.creator;
        if (entry.type === 'movie' && details.runtimeMinutes) {
          patch.runtimeMinutes = details.runtimeMinutes;
        }
        if (entry.type === 'tv') {
          if (details.totalSeasons) patch.totalSeasons = details.totalSeasons;
          if (details.totalEpisodes) patch.totalEpisodes = details.totalEpisodes;
        }
        if (entry.type === 'book' && details.pageCount) {
          patch.pageCount = details.pageCount;
        }
        if (details.languages && details.languages.length > 0) {
          patch.languages = details.languages;
        }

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
    for (let i = 0; i < targets.length; i += 1) {
      const target = targets[i];
      try {
        const details = await fetchEntryDetails(
          target.type,
          target.externalId,
          target.title,
          undefined,
          target.releaseYear
        );
        if (details) {
          const patch: Partial<Entry> = {};
          if (details.posterUrl) {
            patch.posterUrl = details.posterUrl;
            fixedCount += 1;
          }
          if (details.releaseYear && !target.releaseYear) patch.releaseYear = details.releaseYear;
          if (details.creator && !target.creator) patch.creator = details.creator;
          if (target.type === 'movie' && details.runtimeMinutes) {
            patch.runtimeMinutes = details.runtimeMinutes;
          }
          if (target.type === 'tv') {
            if (details.totalSeasons) patch.totalSeasons = details.totalSeasons;
            if (details.totalEpisodes) patch.totalEpisodes = details.totalEpisodes;
          }
          if (target.type === 'book' && details.pageCount) {
            patch.pageCount = details.pageCount;
          }
          if (details.languages && details.languages.length > 0) {
            patch.languages = details.languages;
          }
          if (Object.keys(patch).length > 0) {
            await updateEntryFields(target.id, patch);
          }
        }
      } catch {
        // Keep processing remaining entries
      }
      onProgress({ done: i + 1, total: targets.length });
    }

    showToast(
      fixedCount > 0
        ? `Updated ${fixedCount} of ${targets.length} posters`
        : 'No new posters found'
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
      const mode = await exportBackupFile(payload);
      showToast(mode === 'shared' ? 'Backup ready to share' : 'Backup downloaded');
    } catch {
      showToast('Could not export backup');
    }
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const payload = parseBackupFile(text);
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
              onBack={() => setTimelineDetail(null)}
              onSelectEntry={(entry) => setDetailEntryId(entry.id)}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPage
              theme={theme}
              onThemeChange={setTheme}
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
        {!recordOpen && <BottomNav activeTab={activeTab} onChange={handleTabChange} />}

        {/* Entry detail bottom sheet */}
        <EntryDetailSheet
          entry={activeDetailEntry}
          isDark={isDark}
          onClose={() => setDetailEntryId(null)}
          onEdit={handleOpenEdit}
          onDelete={(id) => void handleDeleteEntry(id)}
          onRefreshDetails={async (entry, manual) => {
            const ok = await handleRefreshEntryDetails(entry);
            if (manual) {
              showToast(ok ? 'Details refreshed' : 'Could not refresh details');
            }
            return ok;
          }}
        />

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
