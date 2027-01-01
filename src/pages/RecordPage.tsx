import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, Minus, Plus, WifiOff, X } from 'lucide-react';
import {
  fetchEntryDetails,
  fetchSuggestions,
  getProviderLabel,
  OMDB_MISSING_KEY_MESSAGE,
} from '../api/suggestions';
import { CONFIG } from '../config';
import type { Entry, EntryDetails, EntrySource, EntryType, Suggestion } from '../types';
import { normalizePosterUrl } from '../utils/format';
import { getRewatchableLabel } from '../utils/summary';
import { generateId } from '../utils/uuid';
import { BookCover } from '../components/BookCover';
import { Chips, type ChipOption } from '../components/Chips';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { LanguageSelect } from '../components/LanguageSelect';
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
  const [watchedLanguage, setWatchedLanguage] = useState<string>(
    editingEntry?.watchedLanguage ?? editingEntry?.languages?.[0] ?? ''
  );
  const [consumedAt, setConsumedAt] = useState<string>(editingEntry?.consumedAt ?? todayISO);
  const [remarks, setRemarks] = useState<string>(editingEntry?.remarks ?? '');

  // Stored rich metadata (fetched automatically, never asks for runtime)
  const [titleLanguages, setTitleLanguages] = useState<string[]>(editingEntry?.languages ?? []);
  const [fetchedDetails, setFetchedDetails] = useState<EntryDetails | null>(() =>
    editingEntry
      ? {
          posterUrl: editingEntry.posterUrl,
          releaseYear: editingEntry.releaseYear,
          creator: editingEntry.creator,
          runtimeMinutes: editingEntry.runtimeMinutes,
          totalSeasons: editingEntry.totalSeasons,
          totalEpisodes: editingEntry.totalEpisodes,
          pageCount: editingEntry.pageCount,
          languages: editingEntry.languages,
          imdbId: editingEntry.imdbId,
          plot: editingEntry.plot,
          director: editingEntry.director,
          writers: editingEntry.writers,
          actors: editingEntry.actors,
          genres: editingEntry.genres,
          imdbRating: editingEntry.imdbRating,
          imdbVotes: editingEntry.imdbVotes,
          description: editingEntry.description,
          publisher: editingEntry.publisher,
          isbn: editingEntry.isbn,
          coverId: editingEntry.coverId,
          coverEditionKey: editingEntry.coverEditionKey,
          subjects: editingEntry.subjects,
          olRating: editingEntry.olRating,
          olRatingCount: editingEntry.olRatingCount,
          authors: editingEntry.authors,
          olWorkKey: editingEntry.olWorkKey,
        }
      : null
  );

  // TV seasons state
  const [totalSeasons, setTotalSeasons] = useState<number | undefined>(editingEntry?.totalSeasons);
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

  // Suggestion search state
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const skipNextSearchRef = useRef<boolean>(Boolean(editingEntry));
  const userTouchedLanguageRef = useRef<boolean>(Boolean(editingEntry?.watchedLanguage));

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
      watchedLanguage: editingEntry?.watchedLanguage ?? editingEntry?.languages?.[0] ?? '',
      consumedAt: editingEntry?.consumedAt ?? todayISO,
      remarks: editingEntry?.remarks ?? '',
      posterUrl: editingEntry?.posterUrl ?? '',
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
    watchedLanguage.trim() !== initialSnapshot.watchedLanguage.trim() ||
    consumedAt !== initialSnapshot.consumedAt ||
    remarks !== initialSnapshot.remarks ||
    (posterUrl ?? '') !== initialSnapshot.posterUrl ||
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

  const applyFetchedDetails = (details: EntryDetails) => {
    setFetchedDetails((prev) => ({
      ...prev,
      ...details,
      posterUrl: details.posterUrl ?? prev?.posterUrl,
      releaseYear: details.releaseYear ?? prev?.releaseYear,
      creator: details.creator ?? prev?.creator,
      runtimeMinutes: details.runtimeMinutes ?? prev?.runtimeMinutes,
      totalSeasons: details.totalSeasons ?? prev?.totalSeasons,
      totalEpisodes: details.totalEpisodes ?? prev?.totalEpisodes,
      pageCount: details.pageCount ?? prev?.pageCount,
      languages:
        details.languages && details.languages.length > 0
          ? details.languages
          : prev?.languages,
      imdbId: details.imdbId ?? prev?.imdbId,
      plot: details.plot ?? prev?.plot,
      director: details.director ?? prev?.director,
      writers: details.writers ?? prev?.writers,
      actors: details.actors ?? prev?.actors,
      genres: details.genres ?? prev?.genres,
      imdbRating: details.imdbRating ?? prev?.imdbRating,
      imdbVotes: details.imdbVotes ?? prev?.imdbVotes,
      description: details.description ?? prev?.description,
      publisher: details.publisher ?? prev?.publisher,
      isbn: details.isbn ?? prev?.isbn,
      coverId: details.coverId ?? prev?.coverId,
      coverEditionKey: details.coverEditionKey ?? prev?.coverEditionKey,
      subjects: details.subjects ?? prev?.subjects,
      olRating: details.olRating ?? prev?.olRating,
      olRatingCount: details.olRatingCount ?? prev?.olRatingCount,
      authors: details.authors ?? prev?.authors,
      olWorkKey: details.olWorkKey ?? prev?.olWorkKey,
    }));

    if (details.imdbId) setExternalId(details.imdbId);
    if (details.posterUrl) setPosterUrl((prev) => details.posterUrl ?? prev);
    if (details.releaseYear) setReleaseYear(details.releaseYear);
    if (details.creator) setCreator((prev) => prev ?? details.creator);
    if (details.totalSeasons) {
      setTotalSeasons(details.totalSeasons);
      setManualSeasonCount(details.totalSeasons);
    }
    if (details.languages && details.languages.length > 0) {
      setTitleLanguages(details.languages);
      if (!userTouchedLanguageRef.current) {
        setWatchedLanguage(details.languages[0]);
      }
    }
  };

  // When editing an existing TV series with an imdbId and missing totalSeasons, fetch from OMDb (cached)
  useEffect(() => {
    if (type !== 'tv' || !externalId.trim() || totalSeasons) return;

    const controller = new AbortController();
    setLoadingSeasons(true);
    void fetchEntryDetails('tv', externalId, title, controller.signal, releaseYear, {
      imdbId: fetchedDetails?.imdbId,
    })
      .then((details) => {
        if (controller.signal.aborted || !details) return;
        applyFetchedDetails(details);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoadingSeasons(false);
      });

    return () => controller.abort();
  }, [type, externalId]);

  const omdbKeyMissingForType = type !== 'book' && !CONFIG.OMDB_API_KEY;

  // Debounced live suggestion search (OMDb for movies/TV after 3 chars, Open Library for books)
  useEffect(() => {
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      return;
    }

    const query = title.trim();
    if (!query || omdbKeyMissingForType) {
      setSuggestions([]);
      setSearchError(null);
      setHasSearched(false);
      setIsSearching(false);
      setDropdownOpen(false);
      return;
    }

    const controller = new AbortController();
    if (type === 'book' || query.length >= CONFIG.OMDB_MIN_QUERY_LENGTH) {
      setDropdownOpen(true);
      setIsSearching(true);
    } else {
      setDropdownOpen(false);
      setIsSearching(false);
      setSuggestions([]);
      setHasSearched(false);
    }
    setSearchError(null);

    const timer = window.setTimeout(() => {
      void fetchSuggestions(type, query, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return;
          if (result.tooShort) {
            setSuggestions([]);
            setSearchError(null);
            setHasSearched(false);
            setIsSearching(false);
            setDropdownOpen(false);
            return;
          }
          setSuggestions(result.suggestions);
          setSearchError(result.message ?? null);
          setHasSearched(true);
          setIsSearching(false);
          setDropdownOpen(true);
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
  }, [title, type, omdbKeyMissingForType]);

  const handleTypeChange = (nextType: EntryType) => {
    if (nextType === type) return;
    setType(nextType);
    setPosterUrl(undefined);
    setExternalId('');
    setSource('manual');
    setReleaseYear(undefined);
    setCreator(undefined);
    setFetchedDetails(null);
    setTitleLanguages([]);
    userTouchedLanguageRef.current = false;
    setWatchedLanguage('');
    setTotalSeasons(undefined);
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
      setFetchedDetails(null);
      setTitleLanguages([]);
      setTotalSeasons(undefined);
      setWatchedSeasons([]);
    }
  };

  const handleSelectSuggestion = (item: Suggestion) => {
    skipNextSearchRef.current = true;
    userTouchedLanguageRef.current = false;
    const resolvedExternalId =
      item.source === 'omdb' ? item.imdbId ?? item.externalId : item.externalId;

    setTitle(item.title);
    setPosterUrl(normalizePosterUrl(item.posterUrl));
    setExternalId(resolvedExternalId);
    setSource(item.source);
    setReleaseYear(item.releaseYear);
    setCreator(item.creator);
    setDropdownOpen(false);
    setSuggestions([]);
    setHasSearched(false);
    setSearchError(null);
    setValidationErrors((prev) => ({ ...prev, title: undefined, seasons: undefined }));

    setFetchedDetails({
      posterUrl: normalizePosterUrl(item.posterUrl),
      releaseYear: item.releaseYear,
      creator: item.creator,
      runtimeMinutes: item.runtimeMinutes,
      totalSeasons: item.totalSeasons,
      totalEpisodes: item.totalEpisodes,
      pageCount: item.pageCount,
      languages: item.languages,
      imdbId: item.imdbId,
      olWorkKey: item.olWorkKey,
      coverId: item.coverId,
      coverEditionKey: item.coverEditionKey,
      isbn: item.isbn,
    });

    if (item.languages?.length) {
      setTitleLanguages(item.languages);
      setWatchedLanguage(item.languages[0]);
    } else {
      setTitleLanguages([]);
      setWatchedLanguage('');
    }

    if (type === 'tv') {
      setWatchedSeasons([]);
      setTotalSeasons(undefined);
      setManualSeasonCount(1);
      setLoadingSeasons(true);
      void fetchEntryDetails('tv', resolvedExternalId, item.title, undefined, item.releaseYear, {
        imdbId: item.imdbId,
      })
        .then((details) => {
          if (details) applyFetchedDetails(details);
        })
        .catch(() => {})
        .finally(() => setLoadingSeasons(false));
    } else {
      void fetchEntryDetails(type, resolvedExternalId, item.title, undefined, item.releaseYear, {
        imdbId: item.imdbId,
        olWorkKey: item.olWorkKey,
        author: item.creator,
      })
        .then((details) => {
          if (details) applyFetchedDetails(details);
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
    setFetchedDetails(null);
    setTitleLanguages([]);
    setTotalSeasons(undefined);
    setWatchedSeasons([]);
  };

  const showSeasonStepper = type === 'tv' && !totalSeasons;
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
    } else if (consumedAt > todayISO) {
      errors.consumedAt = 'Please pick today or an earlier date.';
    }

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    setSaving(true);
    try {
      let merged: EntryDetails = { ...fetchedDetails };

      const needsFetch =
        externalId.trim().length > 0 &&
        (type === 'book'
          ? !merged.description && !merged.olRating && !merged.publisher
          : !merged.plot || !merged.runtimeMinutes || (type === 'tv' && !merged.totalSeasons));

      if (needsFetch) {
        try {
          const latest = await fetchEntryDetails(
            type,
            externalId,
            title.trim(),
            undefined,
            releaseYear,
            { imdbId: merged.imdbId, olWorkKey: merged.olWorkKey }
          );
          if (latest) {
            merged = {
              ...merged,
              ...latest,
              posterUrl: latest.posterUrl ?? merged.posterUrl,
              releaseYear: latest.releaseYear ?? merged.releaseYear,
              creator: latest.creator ?? merged.creator,
              runtimeMinutes: latest.runtimeMinutes ?? merged.runtimeMinutes,
              totalSeasons: latest.totalSeasons ?? merged.totalSeasons,
              totalEpisodes: latest.totalEpisodes ?? merged.totalEpisodes,
              pageCount: latest.pageCount ?? merged.pageCount,
              languages:
                latest.languages && latest.languages.length > 0
                  ? latest.languages
                  : merged.languages,
              imdbId: latest.imdbId ?? merged.imdbId,
              plot: latest.plot ?? merged.plot,
              director: latest.director ?? merged.director,
              writers: latest.writers ?? merged.writers,
              actors: latest.actors ?? merged.actors,
              genres: latest.genres ?? merged.genres,
              imdbRating: latest.imdbRating ?? merged.imdbRating,
              imdbVotes: latest.imdbVotes ?? merged.imdbVotes,
              description: latest.description ?? merged.description,
              publisher: latest.publisher ?? merged.publisher,
              isbn: latest.isbn ?? merged.isbn,
              coverId: latest.coverId ?? merged.coverId,
              coverEditionKey: latest.coverEditionKey ?? merged.coverEditionKey,
              subjects: latest.subjects ?? merged.subjects,
              olRating: latest.olRating ?? merged.olRating,
              olRatingCount: latest.olRatingCount ?? merged.olRatingCount,
              authors: latest.authors ?? merged.authors,
              olWorkKey: latest.olWorkKey ?? merged.olWorkKey,
            };
          }
        } catch {
          // Never block saving if detail fetch fails
        }
      }

      const finalLanguages =
        merged.languages && merged.languages.length > 0
          ? merged.languages
          : titleLanguages.length > 0
            ? titleLanguages
            : undefined;

      const finalWatchedLanguage =
        watchedLanguage.trim() || finalLanguages?.[0] || undefined;

      const finalImdbId = type === 'book' ? undefined : merged.imdbId;
      const finalSource: EntrySource =
        type === 'book'
          ? source === 'openlibrary'
            ? 'openlibrary'
            : 'manual'
          : finalImdbId || source === 'omdb'
            ? 'omdb'
            : 'manual';
      const finalExternalId =
        type === 'book' ? externalId : finalImdbId ?? externalId;

      const now = new Date().toISOString();
      const entry: Entry = {
        id: editingEntry?.id ?? generateId(),
        type,
        title: title.trim(),
        posterUrl: normalizePosterUrl(merged.posterUrl ?? posterUrl),
        externalId: finalExternalId,
        source: finalSource,
        releaseYear: merged.releaseYear ?? releaseYear,
        creator: merged.creator ?? creator,
        rating,
        rewatchable,
        remarks: remarks.trim(),
        consumedAt,
        createdAt: editingEntry?.createdAt ?? now,
        updatedAt: now,
        needsRefresh: undefined,
        watchedLanguage: finalWatchedLanguage,
        runtimeMinutes: type === 'book' ? undefined : merged.runtimeMinutes,
        pageCount: type === 'book' ? merged.pageCount : undefined,
        totalSeasons:
          type === 'tv' ? merged.totalSeasons ?? totalSeasons ?? manualSeasonCount : undefined,
        totalEpisodes: type === 'tv' ? merged.totalEpisodes : undefined,
        languages: finalLanguages,
        watchedSeasons:
          type === 'tv'
            ? watchedSeasons.slice().sort((a, b) => a - b)
            : undefined,

        // OMDb movie/TV fields
        imdbId: finalImdbId,
        plot: type === 'book' ? undefined : merged.plot,
        director: type === 'book' ? undefined : merged.director,
        writers: type === 'book' ? undefined : merged.writers,
        actors: type === 'book' ? undefined : merged.actors,
        genres: type === 'book' ? undefined : merged.genres,
        imdbRating: type === 'book' ? undefined : merged.imdbRating,
        imdbVotes: type === 'book' ? undefined : merged.imdbVotes,

        // Open Library book fields
        description: type === 'book' ? merged.description : undefined,
        publisher: type === 'book' ? merged.publisher : undefined,
        isbn: type === 'book' ? merged.isbn : undefined,
        coverId: type === 'book' ? merged.coverId : undefined,
        coverEditionKey: type === 'book' ? merged.coverEditionKey : undefined,
        subjects: type === 'book' ? merged.subjects?.slice(0, 5) : undefined,
        olRating: type === 'book' ? merged.olRating : undefined,
        olRatingCount: type === 'book' ? merged.olRatingCount : undefined,
        authors: type === 'book' ? merged.authors : undefined,
        olWorkKey: type === 'book' ? merged.olWorkKey : undefined,
      };

      await onSave(entry, isEditing);
    } finally {
      setSaving(false);
    }
  };

  const namePlaceholder =
    type === 'movie'
      ? 'Search or type a movie (e.g. Dune 2021)'
      : type === 'tv'
        ? 'Search or type a TV series title'
        : 'Search or type a book title';

  const languageLabel = type === 'book' ? 'Read in (language)' : 'Watched in (language)';
  const dateLabel = type === 'book' ? 'Read on' : 'Watched on';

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
            {/* 1. Date */}
            <div className="flex flex-col gap-2">
              <label
                htmlFor="entry-date-input"
                className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark"
              >
                {dateLabel}
              </label>
              <input
                id="entry-date-input"
                type="date"
                value={consumedAt}
                max={todayISO}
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

            {/* 2. Type */}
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
              <label
                htmlFor="entry-title-input"
                className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark"
              >
                Name
              </label>

              <input
                id="entry-title-input"
                type="text"
                autoComplete="off"
                autoCorrect="off"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                onFocus={() => {
                  if (
                    title.trim() &&
                    !omdbKeyMissingForType &&
                    (suggestions.length > 0 || searchError || hasSearched)
                  ) {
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

              {omdbKeyMissingForType && (
                <p className="rounded-xl bg-[#F6ECE9] px-3 py-2 text-[12px] font-medium leading-[1.45] text-[#8E3830] dark:bg-[#332321] dark:text-[#EDABA5]">
                  {OMDB_MISSING_KEY_MESSAGE}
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
                    {type === 'book' ? (
                      <BookCover
                        title={title}
                        coverId={fetchedDetails?.coverId}
                        coverEditionKey={fetchedDetails?.coverEditionKey}
                        isbn={fetchedDetails?.isbn}
                        posterUrl={posterUrl}
                        isDark={isDark}
                        size="xs"
                      />
                    ) : (
                      <PosterImage
                        title={title}
                        posterUrl={posterUrl}
                        isDark={isDark}
                        size="xs"
                        loading="eager"
                      />
                    )}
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
              {dropdownOpen && !omdbKeyMissingForType && (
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
                          {type === 'book' ? (
                            <BookCover
                              title={item.title}
                              coverId={item.coverId}
                              coverEditionKey={item.coverEditionKey}
                              isbn={item.isbn}
                              posterUrl={item.posterUrl}
                              isDark={isDark}
                              size="xs"
                            />
                          ) : (
                            <PosterImage
                              title={item.title}
                              posterUrl={item.posterUrl}
                              isDark={isDark}
                              size="xs"
                              loading="eager"
                            />
                          )}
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

            {/* 5. Rewatchable / Re-readable checkbox */}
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

            {/* 6. Watched in / Read in (language) */}
            <LanguageSelect
              id="entry-language-select"
              label={languageLabel}
              value={watchedLanguage}
              onChange={(lang) => {
                userTouchedLanguageRef.current = true;
                setWatchedLanguage(lang);
              }}
              titleLanguages={titleLanguages}
              placeholder={type === 'book' ? 'Select reading language' : 'Select audio language'}
            />

            {/* 7. Seasons watched (TV Series only) */}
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
                      {showSeasonStepper && (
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

            {/* 8. Remarks */}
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
