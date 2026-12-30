import { useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Activity,
  BookPlus,
  CalendarClock,
  CheckCircle2,
  Download,
  ImageDown,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  getActiveProviders,
  getProviderLabel,
  resetTmdbBreaker,
  runConnectionTests,
} from '../api/suggestions';
import { CONFIG, getTmdbKeyTypeLabel } from '../config';
import type { ConnectionCheckItem, ThemeMode } from '../types';
import { formatDisplayDate } from '../utils/date';
import { Chips, type ChipOption } from '../components/Chips';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PWAInstallRow } from '../components/PWAInstallRow';

const THEME_OPTIONS: readonly ChipOption<ThemeMode>[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export interface PosterFixProgress {
  done: number;
  total: number;
}

interface SettingsPageProps {
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  entryCount: number;
  missingPosterEligibleCount: number;
  simulatedDate: string | null;
  todayISO: string;
  onSetSimulatedDate: (dateISO: string | null) => void;
  onExport: () => Promise<void>;
  onImportFile: (file: File) => Promise<void>;
  onLoadSampleData: () => Promise<void>;
  onFixMissingPosters: (onProgress: (progress: PosterFixProgress) => void) => Promise<void>;
  onDeleteAll: () => Promise<void>;
}

export function SettingsPage({
  theme,
  onThemeChange,
  entryCount,
  missingPosterEligibleCount,
  simulatedDate,
  todayISO,
  onSetSimulatedDate,
  onExport,
  onImportFile,
  onLoadSampleData,
  onFixMissingPosters,
  onDeleteAll,
}: SettingsPageProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busyAction, setBusyAction] = useState<
    'export' | 'import' | 'sample' | 'delete' | 'test' | 'fixPosters' | null
  >(null);
  const [deleteStep, setDeleteStep] = useState<0 | 1 | 2>(0);
  const [connectionResults, setConnectionResults] = useState<ConnectionCheckItem[] | null>(null);
  const [posterProgress, setPosterProgress] = useState<PosterFixProgress | null>(null);
  const [activeProviders, setActiveProviders] = useState(() => getActiveProviders());

  const platformLabel = Capacitor.isNativePlatform() ? 'Android' : 'Web';
  const tmdbKeyLabel = getTmdbKeyTypeLabel(CONFIG.TMDB_KEY_TYPE);
  const omdbKeyLabel = CONFIG.OMDB_API_KEY ? 'present' : 'missing';

  const handleExportClick = async () => {
    setBusyAction('export');
    try {
      await onExport();
    } finally {
      setBusyAction(null);
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusyAction('import');
    try {
      await onImportFile(file);
    } finally {
      setBusyAction(null);
    }
  };

  const handleLoadSample = async () => {
    setBusyAction('sample');
    try {
      await onLoadSampleData();
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunTests = async () => {
    setBusyAction('test');
    setConnectionResults(null);
    try {
      const results = await runConnectionTests();
      setConnectionResults(results);
      setActiveProviders(getActiveProviders());
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetBreaker = () => {
    resetTmdbBreaker();
    setActiveProviders(getActiveProviders());
  };

  const handleFixPosters = async () => {
    setBusyAction('fixPosters');
    setPosterProgress({ done: 0, total: missingPosterEligibleCount });
    try {
      await onFixMissingPosters((progress) => setPosterProgress(progress));
      setActiveProviders(getActiveProviders());
    } finally {
      setBusyAction(null);
      setPosterProgress(null);
    }
  };

  const handleFinalDelete = async () => {
    setDeleteStep(0);
    setBusyAction('delete');
    try {
      await onDeleteAll();
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col px-4 pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-safe-nav">
      <header className="pb-5">
        <h1 className="font-display text-[26px] font-semibold tracking-tight text-ink dark:text-ink-dark">
          Settings
        </h1>
      </header>

      <div className="flex flex-col gap-7">
        {/* Appearance */}
        <section className="flex flex-col gap-3">
          <h2 className="px-1 text-[13px] font-semibold text-ink-muted dark:text-ink-muted-dark">
            Appearance
          </h2>
          <Chips
            options={THEME_OPTIONS}
            value={theme}
            onChange={onThemeChange}
            ariaLabel="App theme"
            size="md"
          />
          <PWAInstallRow />
        </section>

        {/* Data */}
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[13px] font-semibold text-ink-muted dark:text-ink-muted-dark">
              Data
            </h2>
            <span className="text-[12px] tabular-nums text-ink-muted dark:text-ink-muted-dark">
              {entryCount} saved
            </span>
          </div>

          <div className="flex flex-col divide-y divide-hairline overflow-hidden rounded-[20px] bg-surface shadow-[0_1px_4px_rgba(31,29,26,0.04)] dark:divide-hairline-dark dark:bg-surface-dark">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleExportClick()}
              className="flex min-h-[56px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-surface-muted/55 active:bg-surface-muted disabled:opacity-60 dark:hover:bg-surface-muted-dark/55"
            >
              <Download
                className="h-[18px] w-[18px] shrink-0 text-accent dark:text-accent-dark"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium text-ink dark:text-ink-dark">
                  {busyAction === 'export' ? 'Exporting backup…' : 'Export backup'}
                </p>
                <p className="text-[12px] text-ink-muted dark:text-ink-muted-dark">
                  Save all entries and year notes as JSON
                </p>
              </div>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[56px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-surface-muted/55 active:bg-surface-muted disabled:opacity-60 dark:hover:bg-surface-muted-dark/55"
            >
              <Upload
                className="h-[18px] w-[18px] shrink-0 text-accent dark:text-accent-dark"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium text-ink dark:text-ink-dark">
                  {busyAction === 'import' ? 'Importing backup…' : 'Import backup'}
                </p>
                <p className="text-[12px] text-ink-muted dark:text-ink-muted-dark">
                  Merge a JSON file, skipping duplicates
                </p>
              </div>
            </button>

            <button
              type="button"
              disabled={busyAction !== null || entryCount === 0}
              onClick={() => setDeleteStep(1)}
              className="flex min-h-[56px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-[#F7EAE8] active:bg-[#EFE1DF] disabled:opacity-45 dark:hover:bg-[#332321]"
            >
              <Trash2
                className="h-[18px] w-[18px] shrink-0 text-[#A63D34] dark:text-[#E68A82]"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium text-[#A63D34] dark:text-[#E68A82]">
                  Delete all data
                </p>
                <p className="text-[12px] text-ink-muted dark:text-ink-muted-dark">
                  Permanently clear this device’s shelf
                </p>
              </div>
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
        </section>

        {/* Developer / Testing tools */}
        <section className="flex flex-col gap-2.5">
          <h2 className="px-1 text-[13px] font-semibold text-ink-muted dark:text-ink-muted-dark">
            Developer
          </h2>

          <div className="flex flex-col divide-y divide-hairline overflow-hidden rounded-[20px] bg-surface shadow-[0_1px_4px_rgba(31,29,26,0.04)] dark:divide-hairline-dark dark:bg-surface-dark">
            {/* Key & runtime diagnostics */}
            <div className="flex items-center justify-between gap-4 px-4 py-2.5 text-[13px]">
              <span className="text-ink-muted dark:text-ink-muted-dark">TMDB key</span>
              <span className="font-medium text-ink dark:text-ink-dark">{tmdbKeyLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-4 px-4 py-2.5 text-[13px]">
              <span className="text-ink-muted dark:text-ink-muted-dark">OMDb key</span>
              <span className="font-medium text-ink dark:text-ink-dark">{omdbKeyLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-4 px-4 py-2.5 text-[13px]">
              <span className="text-ink-muted dark:text-ink-muted-dark">Platform</span>
              <span className="font-medium text-ink dark:text-ink-dark">{platformLabel}</span>
            </div>

            {/* Active providers */}
            <div className="flex flex-col gap-2 px-4 py-3 text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-ink dark:text-ink-dark">Active providers</span>
                {activeProviders.tmdbBreakerOpen && (
                  <button
                    type="button"
                    onClick={handleResetBreaker}
                    className="text-[12px] font-medium text-accent hover:underline dark:text-accent-dark"
                  >
                    Retry TMDB now
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2 text-[12px]">
                <div>
                  <p className="text-ink-muted dark:text-ink-muted-dark">Movies</p>
                  <p className="font-medium text-ink dark:text-ink-dark">
                    {getProviderLabel(activeProviders.movie)}
                  </p>
                </div>
                <div>
                  <p className="text-ink-muted dark:text-ink-muted-dark">TV</p>
                  <p className="font-medium text-ink dark:text-ink-dark">
                    {getProviderLabel(activeProviders.tv)}
                  </p>
                </div>
                <div>
                  <p className="text-ink-muted dark:text-ink-muted-dark">Books</p>
                  <p className="font-medium text-ink dark:text-ink-dark">
                    {getProviderLabel(activeProviders.book)}
                  </p>
                </div>
              </div>
              {activeProviders.tmdbBreakerOpen && (
                <p className="text-[12px] text-ink-muted dark:text-ink-muted-dark">
                  TMDB paused after repeated failures ({activeProviders.breakerRemainingMinutes}{' '}
                  min remaining).
                </p>
              )}
            </div>

            {/* Test connections */}
            <div className="flex flex-col">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleRunTests()}
                className="flex min-h-[56px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-surface-muted/55 active:bg-surface-muted disabled:opacity-60 dark:hover:bg-surface-muted-dark/55"
              >
                {busyAction === 'test' ? (
                  <Loader2
                    className="h-[18px] w-[18px] shrink-0 animate-spin text-accent dark:text-accent-dark"
                    aria-hidden="true"
                  />
                ) : (
                  <Activity
                    className="h-[18px] w-[18px] shrink-0 text-accent dark:text-accent-dark"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-medium text-ink dark:text-ink-dark">
                    {busyAction === 'test' ? 'Testing connections…' : 'Test connections'}
                  </p>
                  <p className="text-[12px] text-ink-muted dark:text-ink-muted-dark">
                    Check TMDB, OMDb, TVMaze, Open Library, and images
                  </p>
                </div>
              </button>

              {connectionResults && (
                <div className="flex flex-col gap-2.5 border-t border-hairline/70 bg-surface-muted/40 px-4 py-3 dark:border-hairline-dark/70 dark:bg-surface-muted-dark/40">
                  {connectionResults.map((item) => (
                    <div key={item.id} className="flex items-start gap-2.5 text-[13px]">
                      {item.status === 'pass' ? (
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-accent dark:text-accent-dark"
                          aria-hidden="true"
                        />
                      ) : (
                        <XCircle
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#B13D33] dark:text-[#E68A82]"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-ink dark:text-ink-dark">
                          {item.label} —{' '}
                          <span
                            className={
                              item.status === 'pass'
                                ? 'text-accent dark:text-accent-dark'
                                : 'text-[#B13D33] dark:text-[#E68A82]'
                            }
                          >
                            {item.status === 'pass' ? 'Pass' : 'Fail'}
                          </span>
                        </p>
                        <p className="text-[12px] leading-[1.4] text-ink-muted dark:text-ink-muted-dark break-words">
                          {item.detail}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Fix missing posters */}
            <div className="flex flex-col">
              <button
                type="button"
                disabled={busyAction !== null || missingPosterEligibleCount === 0}
                onClick={() => void handleFixPosters()}
                className="flex min-h-[56px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-surface-muted/55 active:bg-surface-muted disabled:opacity-45 dark:hover:bg-surface-muted-dark/55"
              >
                {busyAction === 'fixPosters' ? (
                  <Loader2
                    className="h-[18px] w-[18px] shrink-0 animate-spin text-accent dark:text-accent-dark"
                    aria-hidden="true"
                  />
                ) : (
                  <ImageDown
                    className="h-[18px] w-[18px] shrink-0 text-accent dark:text-accent-dark"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-medium text-ink dark:text-ink-dark">
                    {busyAction === 'fixPosters'
                      ? 'Fixing missing posters…'
                      : 'Fix missing posters'}
                  </p>
                  <p className="text-[12px] tabular-nums text-ink-muted dark:text-ink-muted-dark">
                    {missingPosterEligibleCount > 0
                      ? `${missingPosterEligibleCount} ${
                          missingPosterEligibleCount === 1 ? 'entry' : 'entries'
                        } eligible to refresh`
                      : 'No matched entries are missing posters'}
                  </p>
                </div>
              </button>

              {posterProgress && posterProgress.total > 0 && (
                <div className="flex flex-col gap-1.5 border-t border-hairline/70 px-4 py-2.5 dark:border-hairline-dark/70">
                  <div className="flex items-center justify-between text-[12px] tabular-nums text-ink-muted dark:text-ink-muted-dark">
                    <span>Refreshing entries</span>
                    <span>
                      {posterProgress.done} / {posterProgress.total}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted dark:bg-surface-muted-dark">
                    <div
                      className="h-full rounded-full bg-accent transition-transform duration-200 dark:bg-accent-dark"
                      style={{
                        width: `${Math.round(
                          (posterProgress.done / posterProgress.total) * 100
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Load sample data */}
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleLoadSample()}
              className="flex min-h-[56px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-surface-muted/55 active:bg-surface-muted disabled:opacity-60 dark:hover:bg-surface-muted-dark/55"
            >
              <BookPlus
                className="h-[18px] w-[18px] shrink-0 text-accent dark:text-accent-dark"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium text-ink dark:text-ink-dark">
                  {busyAction === 'sample' ? 'Loading samples…' : 'Load sample data'}
                </p>
                <p className="text-[12px] text-ink-muted dark:text-ink-muted-dark">
                  Add ~40 entries across this year and past 3 years
                </p>
              </div>
            </button>

            {/* Simulate today's date */}
            <div className="flex flex-col gap-3 px-4 py-3.5">
              <div className="flex items-start gap-3.5">
                <CalendarClock
                  className="mt-0.5 h-[18px] w-[18px] shrink-0 text-accent dark:text-accent-dark"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="simulate-date-input"
                    className="block text-[15px] font-medium text-ink dark:text-ink-dark"
                  >
                    Simulate today’s date
                  </label>
                  <p className="text-[12px] text-ink-muted dark:text-ink-muted-dark">
                    {simulatedDate
                      ? `Currently simulating ${formatDisplayDate(simulatedDate)}`
                      : `Using device date (${formatDisplayDate(todayISO)})`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 pl-[32px]">
                <input
                  id="simulate-date-input"
                  type="date"
                  value={simulatedDate ?? todayISO}
                  onChange={(e) => onSetSimulatedDate(e.target.value || null)}
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-hairline bg-canvas px-3 text-[14px] tabular-nums text-ink focus:border-accent focus:outline-none dark:border-hairline-dark dark:bg-canvas-dark dark:text-ink-dark dark:focus:border-accent-dark"
                />
                <button
                  type="button"
                  disabled={!simulatedDate}
                  onClick={() => onSetSimulatedDate(null)}
                  className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-surface-muted px-3 text-[13px] font-medium text-ink transition-colors hover:bg-[#E7E2D8] disabled:opacity-45 dark:bg-surface-muted-dark dark:text-ink-dark dark:hover:bg-[#332F2A]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* About */}
        <section className="flex flex-col gap-2.5">
          <h2 className="px-1 text-[13px] font-semibold text-ink-muted dark:text-ink-muted-dark">
            About
          </h2>

          <div className="flex flex-col gap-3 rounded-[20px] bg-surface p-4 text-[13px] leading-[1.55] text-ink-muted shadow-[0_1px_4px_rgba(31,29,26,0.04)] dark:bg-surface-dark dark:text-ink-muted-dark">
            <div className="flex items-center justify-between text-[14px]">
              <span className="font-semibold text-ink dark:text-ink-dark">{CONFIG.APP_NAME}</span>
              <span className="tabular-nums">Version {CONFIG.APP_VERSION}</span>
            </div>

            <p>
              Everything is stored locally on your device in IndexedDB. Export a backup anytime
              before switching devices or reinstalling.
            </p>

            <div className="flex flex-col gap-2 border-t border-hairline pt-3 dark:border-hairline-dark">
              <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
              <p>Movie backup metadata and posters are provided by the OMDb API.</p>
              <p>TV series backup metadata, seasons, and posters are provided by TVMaze.</p>
              <p>Book metadata and cover images are provided by Open Library.</p>
            </div>
          </div>
        </section>
      </div>

      {/* Double confirmation for deleting all data */}
      <ConfirmDialog
        open={deleteStep === 1}
        title="Delete all data?"
        description={`This will remove all ${entryCount} entries and every year note from MovieShelver on this device.`}
        confirmLabel="Continue"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setDeleteStep(0)}
        onConfirm={() => setDeleteStep(2)}
      />

      <ConfirmDialog
        open={deleteStep === 2}
        title="Are you completely sure?"
        description="This action cannot be undone. Make sure you have exported a backup if you want to keep your log."
        confirmLabel="Delete everything"
        cancelLabel="Keep my data"
        destructive
        onCancel={() => setDeleteStep(0)}
        onConfirm={() => void handleFinalDelete()}
      />
    </div>
  );
}
