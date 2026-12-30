import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Minus,
  Plus,
  WifiOff,
  X,
} from 'lucide-react';
import {
  fetchEntryDetails,
  fetchSuggestions,
  getActiveProviders,
  getProviderLabel,
  TMDB_UNAVAILABLE_MESSAGE,
} from '../api/suggestions';
import { CONFIG } from '../config';
import type { Entry, EntrySource, EntryType, ProviderId, Suggestion } from '../types';
import { dedupeLanguages, normalizePosterUrl } from '../utils/format';
import { getRewatchableLabel } from '../utils/summary';
import { generateId } from '../utils/uuid';
import { Chips, type ChipOption } from '../components/Chips';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PosterImage } from '../components/PosterImage';
import { StarRatingInput } from '../components/StarRating';

const TYPE_OPTIONS: readonly ChipOption<EntryType>[] = [
  { value: 'movie', label: 'Movie' },
  { value: 'tv', label: 'TV Series' },
  { value: 'book', label: 'Book' },
];

interface RecordPageProps {
  initialType: EntryType;
  editingEntry: Entry | null;
  todayISO: string;
  isDark: boolean;
  isOnline: boolean;
  onSave: (entry: Entry, isEdit: boolean) => Promise<void>;
  onCancel: () => void;
  registerCloseGuard: (guard: () => void) => void;
}

function parsePositiveIntInput(value: string): number | undefined {
  const num = Number(value.trim());
  if (!Number.isFinite(num) || num <= 0) return undefined;
  return Math.round(num);
}

function parseLanguagesInput(value: string): string[] | undefined {
  const parts = value
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return undefined;
  const cleaned = dedupeLanguages(parts);
  return cleaned.length > 0 ? cleaned : undefined;
}

export function RecordPage({
  initialType,
  editingEntry,
  todayISO,
  isDark,
  isOnline,
  onSave,
  onCancel,
  registerCloseGuard,
}: RecordPageProps) {
  const isEditing = editingEntry !== null;

  const [type, setType] = useState<EntryType>(editingEntry?.type ?? initialType);
  const [title, setTitle] = useState<string>(editingEntry?.title ?? '');
  const [posterUrl, setPosterUrl] = useState<string | undefined>(editingEntry?.posterUrl);
  const [externalId, setExternalId] = useState<string>(editingEntry?.externalId ?? '');
  const [source, setSource] = useState<EntrySource>(editingEntry?.source ?? 'manual');
  const [releaseYear, setReleaseYear] = useState<string | undefined>(editingEntry?.releaseYear);
  const [creator, setCreator] = useState<string | undefined>(editingEntry?.creator);
  const [rating, setRating] = useState<number>(editingEntry?.rating ?? 0);
  const [rewatchable, setRewatchable] = useState<boolean>(editingEntry?.rewatchable ?? false);
  const [consumedAt, setConsumedAt] = useState<string>(editingEntry?.consumedAt ?? todayISO);
  const [remarks, setRemarks] = useState<string>(editingEntry?.remarks ?? '');

  // Metadata details state
  const [runtimeInput, setRuntimeInput] = useState<string>(
    editingEntry?.runtimeMinutes ? String(editingEntry.runtimeMinutes) : ''
  );
  const [pageCountInput, setPageCountInput] = useState<string>(
    editingEntry?.pageCount ? String(editingEntry.pageCount) : ''
  );
  const [totalSeasons, setTotalSeasons] = useState<number | undefined>(editingEntry?.totalSeasons);
  const [totalEpisodesInput, setTotalEpisodesInput] = useState<string>(
    editingEntry?.totalEpisodes ? String(editingEntry.totalEpisodes) : ''
  );
  const [languagesInput, setLanguagesInput] = useState<string>(
    editingEntry?.languages?.join(', ') ?? ''
  );
  const [watchedSeasons, setWatchedSeasons] = useState<number[]>(
    editingEntry?.watchedSeasons ? [...editingEntry.watchedSeasons].sort((a, b) => a - b) : []
  );
  const [manualSeasonCount, setManualSeasonCount] = useState<number>(
    editingEntry?.totalSeasons ??
      (editingEntry?.watchedSeasons?.length
        ? Math.max(...editingEntry.watchedSeasons)
        : 1)
  );
  const [loadingSeasons, setLoadingSeasons] = useState<boolean>(false);
  const [detailsExpanded, setDetailsExpanded] = useState<boolean>(Boolean(editingEntry));

  // Suggestion search & fallback state
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [activeBackupProvider, setActiveBackupProvider] = useState<ProviderId | null>(() => {
    const active = getActiveProviders();
    if (initialType === 'movie' && active.movie !== 'tmdb') return active.movie;
    if (initialType === 'tv' && active.tv !== 'tmdb') return active.tv;
    return null;
  });
  const [hasSearched, setHasSearched] = useState(false);
  const skipNextSearchRef = useRef<boolean>(Boolean(editingEntry));

  // Validation & dialog state
  const [validationErrors, setValidationErrors] = useState<{
    title?: string;
    rating?: string;
    seasons?: string;
    consumedAt?: string;
  }>({});
  const [saving, setSaving] = useState(false);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
  const searchAreaRef = useRef<HTMLDivElement>(null);

  const initialSnapshot = useMemo(
    () => ({
      type: editingEntry?.type ?? initialType,
      title: editingEntry?.title ?? '',
      rating: editingEntry?.rating ?? 0,
      rewatchable: editingEntry?.rewatchable ?? false,
      consumedAt: editingEntry?.consumedAt ?? todayISO,
      remarks: editingEntry?.remarks ?? '',
      posterUrl: editingEntry?.posterUrl ?? '',
      runtimeInput: editingEntry?.runtimeMinutes ? String(editingEntry.runtimeMinutes) : '',
      pageCountInput: editingEntry?.pageCount ? String(editingEntry.pageCount) : '',
      totalEpisodesInput: editingEntry?.totalEpisodes ? String(editingEntry.totalEpisodes) : '',
      languagesInput: editingEntry?.languages?.join(', ') ?? '',
      watchedSeasonsKey: (editingEntry?.watchedSeasons ?? []).slice().sort((a, b) => a - b).join(','),
    }),
    [editingEntry, initialType, todayISO]
  );

  const currentSeasonsKey = watchedSeasons.slice().sort((a, b) => a - b).join(',');

  const hasUnsavedChanges =
    type !== initialSnapshot.type ||
    title.trim() !== initialSnapshot.title.trim() ||
    rating !== initialSnapshot.rating ||
    rewatchable !== initialSnapshot.rewatchable ||
    consumedAt !== initialSnapshot.consumedAt ||
    remarks !== initialSnapshot.remarks ||
    (posterUrl ?? '') !== initialSnapshot.posterUrl ||
    runtimeInput !== initialSnapshot.runtimeInput ||
    pageCountInput !== initialSnapshot.pageCountInput ||
    totalEpisodesInput !== initialSnapshot.totalEpisodesInput ||
    languagesInput !== initialSnapshot.languagesInput ||
    currentSeasonsKey !== initialSnapshot.watchedSeasonsKey;

  const attemptClose = () => {
    if (hasUnsavedChanges) {
      setDiscardDialogOpen(true);
      return;
    }
    onCancel();
  };

  useEffect(() => {
    registerCloseGuard(attemptClose);
  });

  // Refresh backup indicator when switching between Movie / TV / Book
  useEffect(() => {
    const active = getActiveProviders();
    if (type === 'movie' && active.movie !== 'tmdb') {
      setActiveBackupProvider(active.movie);
    } else if (type === 'tv' && active.tv !== 'tmdb') {
      setActiveBackupProvider(active.tv);
    } else {
      setActiveBackupProvider(null);
    }
  }, [type]);

  // Close suggestions dropdown on outside tap
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (
        searchAreaRef.current &&
        !searchAreaRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  // When editing an existing TV series with an externalId and missing totalSeasons, fetch it
  useEffect(() => {
    if (type !== 'tv' || !externalId.trim() || totalSeasons) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const controller = new AbortController();
    setLoadingSeasons(true);
    void fetchEntryDetails('tv', externalId, title, controller.signal, releaseYear)
      .then((details) => {
        if (controller.signal.aborted || !details) return;
        if (details.totalSeasons) {
          setTotalSeasons(details.totalSeasons);
          setManualSeasonCount(details.totalSeasons);
        }
        if (details.totalEpisodes && !totalEpisodesInput) {
          setTotalEpisodesInput(String(details.totalEpisodes));
        }
        if (details.languages?.length && !languagesInput) {
          setLanguagesInput(details.languages.join(', '));
        }
        if (details.posterUrl && !posterUrl) {
          setPosterUrl(details.posterUrl);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoadingSeasons(false);
      });

    return () => controller.abort();
  }, [type, externalId]);

  // Debounced live suggestion search with automatic provider fallback
  useEffect(() => {
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      return;
    }

    const query = title.trim();
    if (!query) {
      setSuggestions([]);
      setSearchError(null);
      setHasSearched(false);
      setIsSearching(false);
      setDropdownOpen(false);
      return;
    }

    const controller = new AbortController();
    setDropdownOpen(true);
    setIsSearching(true);
    setSearchError(null);

    const timer = window.setTimeout(() => {
      void fetchSuggestions(type, query, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return;
          setSuggestions(result.suggestions);
          setSearchError(result.message ?? null);
          setActiveBackupProvider(result.usedFallback ? result.activeProvider : null);
          setHasSearched(true);
          setIsSearching(false);
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setSuggestions([]);
          setSearchError('Search failed. You can still save this title manually.');
          setHasSearched(true);
          setIsSearching(false);
        });
    }, CONFIG.SUGGESTION_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [title, type]);

  const handleTypeChange = (nextType: EntryType) => {
    if (nextType === type) return;
    setType(nextType);
    setPosterUrl(undefined);
    setExternalId('');
    setSource('manual');
    setReleaseYear(undefined);
    setCreator(undefined);
    setRuntimeInput('');
    setPageCountInput('');
    setTotalSeasons(undefined);
    setTotalEpisodesInput('');
    setLanguagesInput('');
    setWatchedSeasons([]);
    setManualSeasonCount(1);
    setSuggestions([]);
    setSearchError(null);
    setHasSearched(false);
    setValidationErrors((prev) => ({ ...prev, seasons: undefined }));
  };

  const handleTitleChange = (nextValue: string) => {
    setTitle(nextValue);
    setValidationErrors((prev) => ({ ...prev, title: undefined }));
    if (source !== 'manual') {
      setSource('manual');
      setExternalId('');
      setPosterUrl(undefined);
      setReleaseYear(undefined);
      setCreator(undefined);
      setTotalSeasons(undefined);
      setTotalEpisodesInput('');
      setWatchedSeasons([]);
    }
  };

  const handleSelectSuggestion = (item: Suggestion) => {
    skipNextSearchRef.current = true;
    setTitle(item.title);
    setPosterUrl(normalizePosterUrl(item.posterUrl));
    setExternalId(item.externalId);
    setSource(item.source);
    setReleaseYear(item.releaseYear);
    setCreator(item.creator);
    setDropdownOpen(false);
    setSuggestions([]);
    setHasSearched(false);
    setSearchError(null);
    setValidationErrors((prev) => ({ ...prev, title: undefined, seasons: undefined }));

    if (item.runtimeMinutes) setRuntimeInput(String(item.runtimeMinutes));
    if (item.pageCount) setPageCountInput(String(item.pageCount));
    if (item.languages?.length) setLanguagesInput(item.languages.join(', '));
    if (item.totalSeasons) {
      setTotalSeasons(item.totalSeasons);
      setManualSeasonCount(item.totalSeasons);
    }
    if (item.totalEpisodes) {
      setTotalEpisodesInput(String(item.totalEpisodes));
    }

    // Fetch rich details immediately after picking a suggestion (especially season list for TV)
    if (type === 'tv') {
      setWatchedSeasons([]);
      setTotalSeasons(undefined);
      setLoadingSeasons(true);
      void fetchEntryDetails('tv', item.externalId, item.title, undefined, item.releaseYear)
        .then((details) => {
          if (!details) return;
          if (details.totalSeasons) {
            setTotalSeasons(details.totalSeasons);
            setManualSeasonCount(details.totalSeasons);
          }
          if (details.totalEpisodes) {
            setTotalEpisodesInput(String(details.totalEpisodes));
          }
          if (details.runtimeMinutes) {
            setRuntimeInput(String(details.runtimeMinutes));
          }
          if (details.languages?.length) {
            setLanguagesInput(details.languages.join(', '));
          }
          if (details.posterUrl) {
            setPosterUrl(details.posterUrl);
          }
        })
        .catch(() => {})
        .finally(() => setLoadingSeasons(false));
    } else if (type === 'movie' || type === 'book') {
      void fetchEntryDetails(type, item.externalId, item.title, undefined, item.releaseYear)
        .then((details) => {
          if (!details) return;
          if (details.runtimeMinutes) setRuntimeInput(String(details.runtimeMinutes));
          if (details.pageCount) setPageCountInput(String(details.pageCount));
          if (details.languages?.length) setLanguagesInput(details.languages.join(', '));
          if (details.posterUrl) setPosterUrl(details.posterUrl);
          if (details.creator && !item.creator) setCreator(details.creator);
        })
        .catch(() => {});
    }
  };

  const handleClearMatch = () => {
    setPosterUrl(undefined);
    setExternalId('');
    setSource('manual');
    setReleaseYear(undefined);
    setCreator(undefined);
    setTotalSeasons(undefined);
    setWatchedSeasons([]);
  };

  const effectiveSeasonCount =
    type === 'tv' ? Math.max(1, totalSeasons ?? manualSeasonCount) : 0;

  const toggleSeason = (seasonNum: number) => {
    setWatchedSeasons((prev) => {
      const exists = prev.includes(seasonNum);
      const next = exists ? prev.filter((n) => n !== seasonNum) : [...prev, seasonNum];
      next.sort((a, b) => a - b);
      if (next.length > 0) {
        setValidationErrors((errs) => ({ ...errs, seasons: undefined }));
      }
      return next;
    });
  };

  const selectAllSeasons = () => {
    const all = Array.from({ length: effectiveSeasonCount }, (_, i) => i + 1);
    setWatchedSeasons(all);
    setValidationErrors((errs) => ({ ...errs, seasons: undefined }));
  };

  const clearSeasons = () => {
    setWatchedSeasons([]);
  };

  const adjustManualSeasonCount = (delta: number) => {
    setManualSeasonCount((prev) => {
      const next = Math.min(50, Math.max(1, prev + delta));
      setWatchedSeasons((selected) => selected.filter((n) => n <= next));
      return next;
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const errors: { title?: string; rating?: string; seasons?: string; consumedAt?: string } = {};

    if (!title.trim()) {
      errors.title = 'Please enter a title.';
    }
    if (rating < 1 || rating > 5) {
      errors.rating = 'Please select a star rating.';
    }
    if (type === 'tv' && watchedSeasons.length === 0) {
      errors.seasons = 'Please select at least one season watched.';
    }
    if (!consumedAt) {
      errors.consumedAt = 'Please pick a date.';
    }

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    setSaving(true);
    try {
      let finalPosterUrl = normalizePosterUrl(posterUrl);
      let finalReleaseYear = releaseYear;
      let finalCreator = creator;
      let finalRuntime = parsePositiveIntInput(runtimeInput);
      let finalPageCount = parsePositiveIntInput(pageCountInput);
      let finalTotalSeasons = type === 'tv' ? totalSeasons ?? manualSeasonCount : undefined;
      let finalTotalEpisodes =
        type === 'tv' ? parsePositiveIntInput(totalEpisodesInput) : undefined;
      let finalLanguages = parseLanguagesInput(languagesInput);

      const needsFetch =
        externalId.trim().length > 0 &&
        (!finalLanguages?.length ||
          (type === 'movie' && !finalRuntime) ||
          (type === 'tv' && !totalSeasons) ||
          (type === 'book' && !finalPageCount) ||
          !finalPosterUrl);

      if (needsFetch && (typeof navigator === 'undefined' || navigator.onLine)) {
        try {
          const fetched = await fetchEntryDetails(
            type,
            externalId,
            title.trim(),
            undefined,
            finalReleaseYear
          );
          if (fetched) {
            if (!finalPosterUrl && fetched.posterUrl) finalPosterUrl = fetched.posterUrl;
            if (!finalReleaseYear && fetched.releaseYear) finalReleaseYear = fetched.releaseYear;
            if (!finalCreator && fetched.creator) finalCreator = fetched.creator;
            if (!finalRuntime && fetched.runtimeMinutes) finalRuntime = fetched.runtimeMinutes;
            if (!finalPageCount && fetched.pageCount) finalPageCount = fetched.pageCount;
            if (type === 'tv' && fetched.totalSeasons) finalTotalSeasons = fetched.totalSeasons;
            if (!finalTotalEpisodes && fetched.totalEpisodes) {
              finalTotalEpisodes = fetched.totalEpisodes;
            }
            if (!finalLanguages?.length && fetched.languages?.length) {
              finalLanguages = fetched.languages;
            }
          }
        } catch {
          // Never block saving if detail fetch fails
        }
      }

      const now = new Date().toISOString();
      const entry: Entry = {
        id: editingEntry?.id ?? generateId(),
        type,
        title: title.trim(),
        posterUrl: finalPosterUrl,
        externalId,
        source,
        releaseYear: finalReleaseYear,
        creator: finalCreator,
        rating,
        rewatchable,
        remarks: remarks.trim(),
        consumedAt,
        createdAt: editingEntry?.createdAt ?? now,
        updatedAt: now,
        runtimeMinutes: type === 'movie' ? finalRuntime : finalRuntime,
        pageCount: type === 'book' ? finalPageCount : undefined,
        totalSeasons: type === 'tv' ? finalTotalSeasons : undefined,
        totalEpisodes: type === 'tv' ? finalTotalEpisodes : undefined,
        languages: finalLanguages,
        watchedSeasons:
          type === 'tv'
            ? watchedSeasons.slice().sort((a, b) => a - b)
            : undefined,
      };

      await onSave(entry, isEditing);
    } finally {
      setSaving(false);
    }
  };

  const namePlaceholder =
    type === 'movie'
      ? 'Search or type a movie title'
      : type === 'tv'
        ? 'Search or type a TV series title'
        : 'Search or type a book title';

  const movieHasNoProviders =
    type === 'movie' && CONFIG.TMDB_KEY_TYPE === 'missing' && !CONFIG.OMDB_API_KEY;
  const isManualTvShow = type === 'tv' && !externalId.trim() && !totalSeasons;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-center bg-canvas text-ink dark:bg-canvas-dark dark:text-ink-dark"
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'Edit entry' : 'Add entry'}
    >
      <div
        className="animate-page-up flex h-full w-full flex-col bg-canvas dark:bg-canvas-dark"
        style={{ maxWidth: `${CONFIG.MAX_APP_WIDTH_PX}px` }}
      >
        {/* Top bar */}
        <header className="flex shrink-0 items-center justify-between border-b border-hairline px-3 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] pb-2 dark:border-hairline-dark">
          <button
            type="button"
            onClick={attemptClose}
            aria-label="Cancel"
            className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>

          <h1 className="font-display text-[19px] font-semibold tracking-tight">
            {isEditing ? 'Edit entry' : 'Add to shelf'}
          </h1>

          <div className="w-[48px]" aria-hidden="true" />
        </header>

        {/* Form content */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="flex flex-1 flex-col overflow-y-auto overscroll-contain"
        >
          <div className="flex flex-col gap-6 px-5 pt-5 pb-8">
            {/* 1. Type */}
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark">
                Type
              </span>
              <Chips
                options={TYPE_OPTIONS}
                value={type}
                onChange={handleTypeChange}
                ariaLabel="Entry type"
                size="lg"
              />
            </div>

            {/* 2. Name with live suggestions */}
            <div ref={searchAreaRef} className="relative flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="entry-title-input"
                  className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark"
                >
                  Name
                </label>
                {activeBackupProvider && (
                  <span className="text-[12px] text-ink-muted dark:text-ink-muted-dark">
                    Using backup search ({getProviderLabel(activeBackupProvider)})
                  </span>
                )}
              </div>

              <input
                id="entry-title-input"
                type="text"
                autoComplete="off"
                autoCorrect="off"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                onFocus={() => {
                  if (title.trim() && (suggestions.length > 0 || searchError || hasSearched)) {
                    setDropdownOpen(true);
                  }
                }}
                placeholder={namePlaceholder}
                className={`min-h-[50px] w-full rounded-2xl border bg-surface px-4 text-[15px] text-ink placeholder:text-ink-muted/65 transition-colors focus:border-accent focus:outline-none dark:bg-surface-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark/55 dark:focus:border-accent-dark ${
                  validationErrors.title
                    ? 'border-[#B13D33] dark:border-[#E68A82]'
                    : 'border-hairline dark:border-hairline-dark'
                }`}
              />

              {movieHasNoProviders && (
                <p className="rounded-xl bg-[#F6ECE9] px-3 py-2 text-[12px] font-medium leading-[1.45] text-[#8E3830] dark:bg-[#332321] dark:text-[#EDABA5]">
                  {TMDB_UNAVAILABLE_MESSAGE}
                </p>
              )}

              {validationErrors.title && (
                <p className="text-[12px] font-medium text-[#A63D34] dark:text-[#E68A82]">
                  {validationErrors.title}
                </p>
              )}

              {/* Matched item preview chip */}
              {source !== 'manual' && (
                <div className="flex items-center gap-3 rounded-2xl bg-surface p-2.5 shadow-[0_1px_4px_rgba(31,29,26,0.05)] dark:bg-surface-dark">
                  <div className="w-10 shrink-0 overflow-hidden rounded-lg">
                    <PosterImage
                      title={title}
                      posterUrl={posterUrl}
                      isDark={isDark}
                      size="xs"
                      loading="eager"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-ink dark:text-ink-dark">
                      {title}
                    </p>
                    <p className="truncate text-[12px] text-ink-muted dark:text-ink-muted-dark">
                      {[releaseYear, creator, getProviderLabel(source)]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearMatch}
                    aria-label="Clear matched poster"
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted hover:text-ink dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* Suggestions dropdown */}
              {dropdownOpen && !movieHasNoProviders && (
                <div
                  role="listbox"
                  aria-label="Title suggestions"
                  className="absolute top-[82px] left-0 right-0 z-20 max-h-[296px] overflow-y-auto overscroll-contain rounded-2xl border border-hairline bg-surface shadow-[0_12px_32px_rgba(31,29,26,0.14)] dark:border-hairline-dark dark:bg-surface-dark dark:shadow-[0_14px_34px_rgba(0,0,0,0.55)]"
                >
                  {isSearching && (
                    <div className="flex items-center gap-2.5 px-4 py-4 text-[13px] text-ink-muted dark:text-ink-muted-dark">
                      <Loader2 className="h-4 w-4 animate-spin text-accent dark:text-accent-dark" />
                      <span>Searching…</span>
                    </div>
                  )}

                  {!isSearching && searchError && (
                    <div className="flex items-start gap-2.5 px-4 py-3.5 text-[13px] leading-[1.45] text-ink-muted dark:text-ink-muted-dark">
                      {!isOnline && (
                        <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>{searchError}</span>
                    </div>
                  )}

                  {!isSearching && !searchError && hasSearched && suggestions.length === 0 && (
                    <div className="px-4 py-4 text-[13px] text-ink-muted dark:text-ink-muted-dark">
                      No results, you can still save it with this name.
                    </div>
                  )}

                  {!isSearching &&
                    suggestions.length > 0 &&
                    suggestions.map((item) => (
                      <button
                        key={item.externalId}
                        type="button"
                        role="option"
                        aria-selected={externalId === item.externalId}
                        onClick={() => handleSelectSuggestion(item)}
                        className="flex min-h-[60px] w-full items-center gap-3 border-b border-hairline/70 px-3.5 py-2.5 text-left transition-colors last:border-b-0 hover:bg-surface-muted/65 active:bg-surface-muted dark:border-hairline-dark/70 dark:hover:bg-surface-muted-dark/65 dark:active:bg-surface-muted-dark"
                      >
                        <div className="w-9 shrink-0 overflow-hidden rounded-md">
                          <PosterImage
                            title={item.title}
                            posterUrl={item.posterUrl}
                            isDark={isDark}
                            size="xs"
                            loading="eager"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14px] font-medium text-ink dark:text-ink-dark">
                            {item.title}
                          </p>
                          {(item.releaseYear || item.creator) && (
                            <p className="truncate text-[12px] text-ink-muted dark:text-ink-muted-dark">
                              {[item.releaseYear, item.creator].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                      </button>
                    ))}
                </div>
              )}
            </div>

            {/* 3. Impact rating */}
            <div className="flex flex-col gap-2">
              <label
                htmlFor="entry-rating-input"
                className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark"
              >
                How impactful was it on you?
              </label>
              <div className="rounded-2xl border border-hairline bg-surface px-3 py-2.5 dark:border-hairline-dark dark:bg-surface-dark">
                <StarRatingInput
                  id="entry-rating-input"
                  value={rating}
                  onChange={(value) => {
                    setRating(value);
                    setValidationErrors((prev) => ({ ...prev, rating: undefined }));
                  }}
                />
              </div>
              {validationErrors.rating && (
                <p className="text-[12px] font-medium text-[#A63D34] dark:text-[#E68A82]">
                  {validationErrors.rating}
                </p>
              )}
            </div>

            {/* 3b. Seasons watched (TV Series only) */}
            {type === 'tv' && (
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark">
                    Seasons watched
                  </span>
                  {!loadingSeasons && (
                    <div className="flex items-center gap-3 text-[12px] font-medium">
                      <button
                        type="button"
                        onClick={selectAllSeasons}
                        className="text-accent hover:underline dark:text-accent-dark"
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        onClick={clearSeasons}
                        className="text-ink-muted hover:text-ink dark:text-ink-muted-dark dark:hover:text-ink-dark"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-3 rounded-2xl border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
                  {loadingSeasons ? (
                    <div className="flex items-center gap-2 py-2 text-[13px] text-ink-muted dark:text-ink-muted-dark">
                      <Loader2 className="h-4 w-4 animate-spin text-accent dark:text-accent-dark" />
                      <span>Loading seasons…</span>
                    </div>
                  ) : (
                    <>
                      {isManualTvShow && (
                        <div className="flex items-center justify-between gap-3 border-b border-hairline pb-3 dark:border-hairline-dark">
                          <span className="text-[13px] text-ink-muted dark:text-ink-muted-dark">
                            How many seasons does it have?
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              aria-label="Decrease seasons"
                              onClick={() => adjustManualSeasonCount(-1)}
                              className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-muted text-ink active:scale-95 dark:bg-surface-muted-dark dark:text-ink-dark"
                            >
                              <Minus className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <span className="min-w-[28px] text-center text-[15px] font-semibold tabular-nums">
                              {manualSeasonCount}
                            </span>
                            <button
                              type="button"
                              aria-label="Increase seasons"
                              onClick={() => adjustManualSeasonCount(1)}
                              className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-muted text-ink active:scale-95 dark:bg-surface-muted-dark dark:text-ink-dark"
                            >
                              <Plus className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap gap-2">
                        {Array.from({ length: effectiveSeasonCount }, (_, i) => {
                          const seasonNumber = i + 1;
                          const selected = watchedSeasons.includes(seasonNumber);
                          return (
                            <button
                              key={seasonNumber}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => toggleSeason(seasonNumber)}
                              className={`min-h-[44px] rounded-xl px-3.5 text-[13px] font-medium tabular-nums transition-all duration-150 active:scale-[0.97] ${
                                selected
                                  ? 'bg-accent text-white dark:bg-accent-dark dark:text-[#121C1A]'
                                  : 'bg-surface-muted text-ink-muted hover:text-ink dark:bg-surface-muted-dark dark:text-ink-muted-dark dark:hover:text-ink-dark'
                              }`}
                            >
                              Season {seasonNumber}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>

                {validationErrors.seasons && (
                  <p className="text-[12px] font-medium text-[#A63D34] dark:text-[#E68A82]">
                    {validationErrors.seasons}
                  </p>
                )}
              </div>
            )}

            {/* 4. Rewatchable / Re-readable checkbox */}
            <button
              type="button"
              role="checkbox"
              aria-checked={rewatchable}
              onClick={() => setRewatchable((prev) => !prev)}
              className="flex min-h-[54px] w-full items-center justify-between rounded-2xl border border-hairline bg-surface px-4 text-left transition-colors active:scale-[0.99] dark:border-hairline-dark dark:bg-surface-dark"
            >
              <span className="text-[15px] font-medium text-ink dark:text-ink-dark">
                {getRewatchableLabel(type, true)}
              </span>
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-lg border transition-colors ${
                  rewatchable
                    ? 'border-accent bg-accent text-white dark:border-accent-dark dark:bg-accent-dark dark:text-[#121C1A]'
                    : 'border-[#C9C2B6] bg-transparent dark:border-[#4A443C]'
                }`}
              >
                {rewatchable && <Check className="h-4 w-4" strokeWidth={2.8} aria-hidden="true" />}
              </span>
            </button>

            {/* 5. Date */}
            <div className="flex flex-col gap-2">
              <label
                htmlFor="entry-date-input"
                className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark"
              >
                Watched / read on
              </label>
              <input
                id="entry-date-input"
                type="date"
                value={consumedAt}
                onChange={(e) => {
                  setConsumedAt(e.target.value);
                  setValidationErrors((prev) => ({ ...prev, consumedAt: undefined }));
                }}
                className={`min-h-[50px] w-full rounded-2xl border bg-surface px-4 text-[15px] tabular-nums text-ink focus:border-accent focus:outline-none dark:bg-surface-dark dark:text-ink-dark dark:focus:border-accent-dark ${
                  validationErrors.consumedAt
                    ? 'border-[#B13D33] dark:border-[#E68A82]'
                    : 'border-hairline dark:border-hairline-dark'
                }`}
              />
              {validationErrors.consumedAt && (
                <p className="text-[12px] font-medium text-[#A63D34] dark:text-[#E68A82]">
                  {validationErrors.consumedAt}
                </p>
              )}
            </div>

            {/* 6. Remarks */}
            <div className="flex flex-col gap-2">
              <label
                htmlFor="entry-remarks-input"
                className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark"
              >
                Remarks (optional)
              </label>
              <textarea
                id="entry-remarks-input"
                rows={4}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="A favorite scene, a line you want to remember, or how it felt…"
                className="w-full resize-none rounded-2xl border border-hairline bg-surface px-4 py-3 text-[15px] leading-[1.55] text-ink placeholder:text-ink-muted/65 focus:border-accent focus:outline-none dark:border-hairline-dark dark:bg-surface-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark/55 dark:focus:border-accent-dark"
              />
            </div>

            {/* Optional manual details section */}
            <div className="flex flex-col rounded-2xl border border-hairline bg-surface/65 dark:border-hairline-dark dark:bg-surface-dark/65">
              <button
                type="button"
                onClick={() => setDetailsExpanded((prev) => !prev)}
                className="flex min-h-[48px] w-full items-center justify-between px-4 text-left text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark"
              >
                <span>Details (runtime, pages, language)</span>
                {detailsExpanded ? (
                  <ChevronUp className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              {detailsExpanded && (
                <div className="flex flex-col gap-3 border-t border-hairline px-4 pt-3.5 pb-4 dark:border-hairline-dark">
                  {type === 'movie' && (
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="entry-runtime-input"
                        className="text-[12px] text-ink-muted dark:text-ink-muted-dark"
                      >
                        Runtime (minutes)
                      </label>
                      <input
                        id="entry-runtime-input"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={runtimeInput}
                        onChange={(e) => setRuntimeInput(e.target.value)}
                        placeholder="e.g. 135"
                        className="min-h-[44px] w-full rounded-xl border border-hairline bg-surface px-3 text-[14px] tabular-nums text-ink focus:border-accent focus:outline-none dark:border-hairline-dark dark:bg-surface-dark dark:text-ink-dark dark:focus:border-accent-dark"
                      />
                    </div>
                  )}

                  {type === 'tv' && (
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="entry-episodes-input"
                        className="text-[12px] text-ink-muted dark:text-ink-muted-dark"
                      >
                        Total episodes (optional)
                      </label>
                      <input
                        id="entry-episodes-input"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={totalEpisodesInput}
                        onChange={(e) => setTotalEpisodesInput(e.target.value)}
                        placeholder="e.g. 24"
                        className="min-h-[44px] w-full rounded-xl border border-hairline bg-surface px-3 text-[14px] tabular-nums text-ink focus:border-accent focus:outline-none dark:border-hairline-dark dark:bg-surface-dark dark:text-ink-dark dark:focus:border-accent-dark"
                      />
                    </div>
                  )}

                  {type === 'book' && (
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="entry-pages-input"
                        className="text-[12px] text-ink-muted dark:text-ink-muted-dark"
                      >
                        Number of pages
                      </label>
                      <input
                        id="entry-pages-input"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={pageCountInput}
                        onChange={(e) => setPageCountInput(e.target.value)}
                        placeholder="e.g. 412"
                        className="min-h-[44px] w-full rounded-xl border border-hairline bg-surface px-3 text-[14px] tabular-nums text-ink focus:border-accent focus:outline-none dark:border-hairline-dark dark:bg-surface-dark dark:text-ink-dark dark:focus:border-accent-dark"
                      />
                    </div>
                  )}

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="entry-languages-input"
                      className="text-[12px] text-ink-muted dark:text-ink-muted-dark"
                    >
                      Language(s), comma-separated
                    </label>
                    <input
                      id="entry-languages-input"
                      type="text"
                      value={languagesInput}
                      onChange={(e) => setLanguagesInput(e.target.value)}
                      placeholder="e.g. English, French"
                      className="min-h-[44px] w-full rounded-xl border border-hairline bg-surface px-3 text-[14px] text-ink focus:border-accent focus:outline-none dark:border-hairline-dark dark:bg-surface-dark dark:text-ink-dark dark:focus:border-accent-dark"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Sticky Save / Cancel bar */}
          <div className="mt-auto shrink-0 border-t border-hairline bg-canvas/95 px-5 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-sm dark:border-hairline-dark dark:bg-canvas-dark/95">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={attemptClose}
                className="min-h-[50px] rounded-2xl bg-surface-muted px-4 text-[15px] font-medium text-ink transition-colors hover:bg-[#E7E2D8] active:scale-[0.98] dark:bg-surface-muted-dark dark:text-ink-dark dark:hover:bg-[#332F2A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[50px] rounded-2xl bg-accent px-4 text-[15px] font-semibold text-white transition-colors hover:bg-accent-hover active:scale-[0.98] disabled:opacity-60 dark:bg-accent-dark dark:text-[#121C1A] dark:hover:opacity-90"
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={discardDialogOpen}
        title="Discard changes?"
        description="You have unsaved changes. If you leave now, they will be lost."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        destructive
        onCancel={() => setDiscardDialogOpen(false)}
        onConfirm={() => {
          setDiscardDialogOpen(false);
          onCancel();
        }}
      />
    </div>
  );
}
