import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Activity,
  ArrowLeft,
  BookPlus,
  Bug,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Download,
  ImageDown,
  Lightbulb,
  Loader2,
  RotateCcw,
  ScanSearch,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { runConnectionTests } from '../api/suggestions';
import { CONFIG } from '../config';
import type {
  ConnectionCheckItem,
  EntryType,
  ImageVisibilitySettings,
  ThemeMode,
} from '../types';
import { formatDisplayDate } from '../utils/date';
import type { LinkRecheckProgress, LinkRecheckResult } from '../utils/linkState';
import { Chips, type ChipOption } from '../components/Chips';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { FeedbackMode } from '../components/FeedbackSheet';
import { PWAInstallRow } from '../components/PWAInstallRow';

const THEME_OPTIONS: readonly ChipOption<ThemeMode>[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const IMAGE_VISIBILITY_OPTIONS: readonly {
  type: EntryType;
  label: string;
  helper: string;
}[] = [
  {
    type: 'movie',
    label: 'Movie posters',
    helper: 'Show posters on shelves, Timeline, and movie details',
  },
  {
    type: 'tv',
    label: 'TV series posters',
    helper: 'Show posters on shelves, Timeline, and series details',
  },
  {
    type: 'book',
    label: 'Book covers',
    helper: 'Show covers on shelves, Timeline, and book details',
  },
];

export interface PosterFixProgress {
  done: number;
  total: number;
  currentTitle?: string;
}

interface SettingsPageProps {
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  showWishlistCount: boolean;
  onSetShowWishlistCount: (visible: boolean) => void;
  imageVisibility: ImageVisibilitySettings;
  onSetTypeImageVisible: (type: EntryType, visible: boolean) => void;
  entryCount: number;
  wishlistCount: number;
  missingPosterEligibleCount: number;
  simulatedDate: string | null;
  todayISO: string;
  onSetSimulatedDate: (dateISO: string | null) => void;
  onExport: () => Promise<void>;
  onImportFile: (file: File) => Promise<void>;
  onLoadSampleData: () => Promise<void>;
  onFixMissingPosters: (onProgress: (progress: PosterFixProgress) => void) => Promise<void>;
  onRecheckLinkedDetails: (
    onProgress: (progress: LinkRecheckProgress) => void
  ) => Promise<LinkRecheckResult>;
  onOpenPosterCheck: () => void;
  onDeleteAll: () => Promise<void>;
  onBack: () => void;
  onOpenFeedback: (mode: FeedbackMode) => void;
  registerCloseGuard?: (guard: () => void) => void;
}

export function SettingsPage({
  theme,
  onThemeChange,
  showWishlistCount,
  onSetShowWishlistCount,
  imageVisibility,
  onSetTypeImageVisible,
  entryCount,
  wishlistCount,
  missingPosterEligibleCount,
  simulatedDate,
  todayISO,
  onSetSimulatedDate,
  onExport,
  onImportFile,
  onLoadSampleData,
  onFixMissingPosters,
  onRecheckLinkedDetails,
  onOpenPosterCheck,
  onDeleteAll,
  onBack,
  onOpenFeedback,
  registerCloseGuard,
}: SettingsPageProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const closingRef = useRef(false);
  const [closing, setClosing] = useState(false);
  const [busyAction, setBusyAction] = useState<
    'export' | 'import' | 'sample' | 'delete' | 'test' | 'fixPosters' | 'recheckLinks' | null
  >(null);
  const [deleteStep, setDeleteStep] = useState<0 | 1 | 2>(0);
  const [connectionResults, setConnectionResults] = useState<ConnectionCheckItem[] | null>(null);
  const [posterProgress, setPosterProgress] = useState<PosterFixProgress | null>(null);
  const [recheckProgress, setRecheckProgress] = useState<LinkRecheckProgress | null>(null);
  const [lastRecheckSummary, setLastRecheckSummary] = useState<string | null>(null);

  const platformLabel = Capacitor.isNativePlatform() ? 'Android' : 'Web';
  const omdbKeyLabel = CONFIG.OMDB_API_KEY ? 'detected' : 'missing';

  const requestClose = useCallback(() => {
    if (deleteStep !== 0) {
      setDeleteStep(0);
      return;
    }
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    window.setTimeout(() => {
      onBack();
    }, 200);
  }, [deleteStep, onBack]);

  useEffect(() => {
    registerCloseGuard?.(requestClose);
  }, [registerCloseGuard, requestClose]);

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (!touch || touch.clientX > 28) {
      swipeStartRef.current = null;
      return;
    }
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = Math.abs(touch.clientY - start.y);
    if (dx > 64 && dx > dy * 1.4) {
      requestClose();
    }
  };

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
    } finally {
      setBusyAction(null);
    }
  };

  const handleFixPosters = async () => {
    setBusyAction('fixPosters');
    setPosterProgress({ done: 0, total: missingPosterEligibleCount });
    try {
      await onFixMissingPosters((progress) => setPosterProgress(progress));
    } finally {
      setBusyAction(null);
      setPosterProgress(null);
    }
  };

  const handleRecheckLinks = async () => {
    setBusyAction('recheckLinks');
    setLastRecheckSummary(null);
    setRecheckProgress({ done: 0, total: 0 });
    try {
      const result = await onRecheckLinkedDetails((progress) => setRecheckProgress(progress));
      setLastRecheckSummary(result.summary);
    } finally {
      setBusyAction(null);
      setRecheckProgress(null);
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
    <div
      className={`fixed inset-0 left-1/2 z-40 flex h-dvh w-full -translate-x-1/2 flex-col bg-canvas text-ink dark:bg-canvas-dark dark:text-ink-dark ${
        closing ? 'animate-slide-out-right' : 'animate-slide-in-right'
      }`}
      style={{ maxWidth: `${CONFIG.MAX_APP_WIDTH_PX}px` }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <header className="sticky top-0 z-10 flex shrink-0 items-center gap-2 border-b border-hairline/70 bg-canvas/95 px-2 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] pb-2.5 backdrop-blur-md dark:border-hairline-dark/70 dark:bg-canvas-dark/95">
        <button
          type="button"
          onClick={requestClose}
          aria-label="Back"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-muted active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:text-ink-dark dark:hover:bg-surface-muted-dark dark:focus-visible:outline-accent-dark"
        >
          <ArrowLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        </button>
        <h1 className="font-display text-[26px] font-bold leading-none tracking-tight text-ink dark:text-ink-dark">
          Settings
        </h1>
      </header>

      <div className="flex-1 overflow-y-auto overscroll-y-contain px-4 pt-5 pb-[calc(env(safe-area-inset-bottom,0px)+2.25rem)]">
        <div className="flex flex-col gap-7">
        {/* Appearance */}
        <section className="flex flex-col gap-3">
          <h2 className="px-1 text-[13px] font-bold text-ink-muted dark:text-ink-muted-dark">
            Appearance
          </h2>
          <Chips
            options={THEME_OPTIONS}
            value={theme}
            onChange={onThemeChange}
            ariaLabel="App theme"
            size="md"
          />
          <div className="overflow-hidden rounded-[20px] bg-surface shadow-[0_1px_4px_rgba(31,29,26,0.04)] dark:bg-surface-dark">
            <button
              type="button"
              role="switch"
              aria-checked={showWishlistCount}
              onClick={() => onSetShowWishlistCount(!showWishlistCount)}
              className="flex min-h-[56px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-surface-muted/55 active:bg-surface-muted dark:hover:bg-surface-muted-dark/55"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium text-ink dark:text-ink-dark">
                  Show wishlist count
                </p>
                <p className="text-[12px] text-ink-muted dark:text-ink-muted-dark">
                  Show the number of wishlisted titles on the heart icon
                </p>
              </div>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 ${
                  showWishlistCount
                    ? 'bg-accent dark:bg-accent-dark'
                    : 'bg-[#D5CFC4] dark:bg-[#3A352E]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                    showWishlistCount ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>
          </div>
          <PWAInstallRow />
        </section>

        {/* Cover images */}
        <section className="flex flex-col gap-2.5">
          <h2 className="px-1 text-[13px] font-bold text-ink-muted dark:text-ink-muted-dark">
            Cover images
          </h2>

          <div className="flex flex-col divide-y divide-hairline overflow-hidden rounded-[20px] bg-surface shadow-[0_1px_4px_rgba(31,29,26,0.04)] dark:divide-hairline-dark dark:bg-surface-dark">
            {IMAGE_VISIBILITY_OPTIONS.map((item) => {
              const checked = imageVisibility[item.type];
              return (
                <button
                  key={item.type}
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  onClick={() => onSetTypeImageVisible(item.type, !checked)}
                  className="flex min-h-[56px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-surface-muted/55 active:bg-surface-muted dark:hover:bg-surface-muted-dark/55"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-medium text-ink dark:text-ink-dark">
                      {item.label}
                    </p>
                    <p className="text-[12px] text-ink-muted dark:text-ink-muted-dark">
                      {item.helper}
                    </p>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 ${
                      checked
                        ? 'bg-accent dark:bg-accent-dark'
                        : 'bg-[#D5CFC4] dark:bg-[#3A352E]'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                        checked ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Data */}
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[13px] font-bold text-ink-muted dark:text-ink-muted-dark">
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
                  Save all entries, wishlist items, and year notes as JSON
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
              disabled={busyAction !== null || (entryCount === 0 && wishlistCount === 0)}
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
          <h2 className="px-1 text-[13px] font-bold text-ink-muted dark:text-ink-muted-dark">
            Developer
          </h2>

          <div className="flex flex-col divide-y divide-hairline overflow-hidden rounded-[20px] bg-surface shadow-[0_1px_4px_rgba(31,29,26,0.04)] dark:divide-hairline-dark dark:bg-surface-dark">
            {/* Key & runtime diagnostics */}
            <div className="flex items-center justify-between gap-4 px-4 py-2.5 text-[13px]">
              <span className="text-ink-muted dark:text-ink-muted-dark">OMDb key</span>
              <span className="font-medium text-ink dark:text-ink-dark">{omdbKeyLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-4 px-4 py-2.5 text-[13px]">
              <span className="text-ink-muted dark:text-ink-muted-dark">Providers</span>
              <span className="text-right font-medium text-ink dark:text-ink-dark">
                OMDb (movies & TV) · Open Library (books)
              </span>
            </div>
            <div className="flex items-center justify-between gap-4 px-4 py-2.5 text-[13px]">
              <span className="text-ink-muted dark:text-ink-muted-dark">Platform</span>
              <span className="font-medium text-ink dark:text-ink-dark">{platformLabel}</span>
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
                    Check OMDb (tt0111161), Open Library, and poster images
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
                        <p className="text-[12px] leading-[1.45] text-ink-muted dark:text-ink-muted-dark break-all">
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
                  <div className="flex items-center justify-between gap-3 text-[12px] tabular-nums text-ink-muted dark:text-ink-muted-dark">
                    <span className="min-w-0 truncate">
                      {posterProgress.currentTitle
                        ? `Checking ${posterProgress.currentTitle}`
                        : 'Refreshing entries'}
                    </span>
                    <span className="shrink-0">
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

            {/* Poster check */}
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={onOpenPosterCheck}
              className="flex min-h-[56px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-surface-muted/55 active:bg-surface-muted disabled:opacity-45 dark:hover:bg-surface-muted-dark/55"
            >
              <ScanSearch
                className="h-[18px] w-[18px] shrink-0 text-accent dark:text-accent-dark"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium text-ink dark:text-ink-dark">
                  Poster check
                </p>
                <p className="text-[12px] text-ink-muted dark:text-ink-muted-dark">
                  Inspect cached posters, spot broken links, and retry failed ones
                </p>
              </div>
              <ChevronRight
                className="h-4 w-4 shrink-0 text-ink-muted/70 dark:text-ink-muted-dark/60"
                aria-hidden="true"
              />
            </button>

            {/* Re-check linked details */}
            <div className="flex flex-col">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleRecheckLinks()}
                className="flex min-h-[56px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-surface-muted/55 active:bg-surface-muted disabled:opacity-45 dark:hover:bg-surface-muted-dark/55"
              >
                {busyAction === 'recheckLinks' ? (
                  <Loader2
                    className="h-[18px] w-[18px] shrink-0 animate-spin text-accent dark:text-accent-dark"
                    aria-hidden="true"
                  />
                ) : (
                  <ShieldCheck
                    className="h-[18px] w-[18px] shrink-0 text-accent dark:text-accent-dark"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-medium text-ink dark:text-ink-dark">
                    {busyAction === 'recheckLinks'
                      ? 'Re-checking linked details…'
                      : 'Re-check linked details'}
                  </p>
                  <p className="text-[12px] text-ink-muted dark:text-ink-muted-dark">
                    {lastRecheckSummary ??
                      'Verify automatically matched entries and clear wrong metadata'}
                  </p>
                </div>
              </button>

              {recheckProgress && recheckProgress.total > 0 && (
                <div className="flex flex-col gap-1.5 border-t border-hairline/70 px-4 py-2.5 dark:border-hairline-dark/70">
                  <div className="flex items-center justify-between gap-3 text-[12px] tabular-nums text-ink-muted dark:text-ink-muted-dark">
                    <span className="min-w-0 truncate">
                      {recheckProgress.currentTitle
                        ? `Checking ${recheckProgress.currentTitle}`
                        : 'Checking linked details'}
                    </span>
                    <span className="shrink-0">
                      {recheckProgress.done} / {recheckProgress.total}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted dark:bg-surface-muted-dark">
                    <div
                      className="h-full rounded-full bg-accent transition-transform duration-200 dark:bg-accent-dark"
                      style={{
                        width: `${Math.round(
                          (recheckProgress.done / recheckProgress.total) * 100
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
                  Add ~40 entries and 6 sample wishlist items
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
          <h2 className="px-1 text-[13px] font-bold text-ink-muted dark:text-ink-muted-dark">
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
              <p>Movie and TV series metadata and posters are provided by the OMDb API.</p>
              <p>Book metadata and cover images are provided by Open Library.</p>
            </div>
          </div>
        </section>

        {/* Feedback */}
        <section className="flex flex-col gap-2.5">
          <h2 className="px-1 text-[13px] font-bold text-ink-muted dark:text-ink-muted-dark">
            Feedback
          </h2>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => onOpenFeedback('bug')}
              className="flex min-h-[60px] w-full items-center gap-3.5 rounded-[20px] bg-surface px-4 py-3 text-left shadow-[0_1px_4px_rgba(31,29,26,0.04)] transition-colors hover:bg-surface-muted/55 active:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:bg-surface-dark dark:hover:bg-surface-muted-dark/55 dark:focus-visible:outline-accent-dark"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent dark:bg-accent-dark-soft dark:text-accent-dark">
                <Bug className="h-[19px] w-[19px]" strokeWidth={1.9} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-ink dark:text-ink-dark">
                  Spotted a bug?
                </p>
                <p className="truncate text-[12px] text-ink-muted dark:text-ink-muted-dark">
                  Tell me what went wrong
                </p>
              </div>
              <ChevronRight
                className="h-4 w-4 shrink-0 text-ink-muted/70 dark:text-ink-muted-dark/60"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => onOpenFeedback('idea')}
              className="flex min-h-[60px] w-full items-center gap-3.5 rounded-[20px] bg-surface px-4 py-3 text-left shadow-[0_1px_4px_rgba(31,29,26,0.04)] transition-colors hover:bg-surface-muted/55 active:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:bg-surface-dark dark:hover:bg-surface-muted-dark/55 dark:focus-visible:outline-accent-dark"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent dark:bg-accent-dark-soft dark:text-accent-dark">
                <Lightbulb className="h-[19px] w-[19px]" strokeWidth={1.9} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-ink dark:text-ink-dark">
                  Got an idea?
                </p>
                <p className="truncate text-[12px] text-ink-muted dark:text-ink-muted-dark">
                  Suggest a feature or a change
                </p>
              </div>
              <ChevronRight
                className="h-4 w-4 shrink-0 text-ink-muted/70 dark:text-ink-muted-dark/60"
                aria-hidden="true"
              />
            </button>
          </div>
        </section>
      </div>
      </div>

      {/* Double confirmation for deleting all data */}
      <ConfirmDialog
        open={deleteStep === 1}
        title="Delete all data?"
        description={`This will remove all ${entryCount} entries, ${wishlistCount} wishlist ${
          wishlistCount === 1 ? 'item' : 'items'
        }, and every year note from MovieShelver on this device.`}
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
