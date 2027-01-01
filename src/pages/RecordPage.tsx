import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Heart,
  History,
  Loader2,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import { useOmdbStatus } from '../api/omdbStatus';
import { fetchEntryDetails } from '../api/suggestions';
import { CONFIG, getPriorityConfig } from '../config';
import { getCachedBookDetails, getCachedOmdbDetails } from '../db';
import type {
  Entry,
  EntryDetails,
  EntrySource,
  EntryType,
  LinkState,
  Suggestion,
  WishlistItem,
} from '../types';
import { formatLongDate, formatShortDate, getEntryYear } from '../utils/date';
import { normalizePosterUrl } from '../utils/format';
import { isSampleItem } from '../utils/linkState';
import {
  extractMatchYear,
  findMatchingWishlistItems,
  findOtherYearMatches,
  findSameYearDuplicate,
  isWishlistItemLinked,
} from '../utils/match';
import { getRewatchableLabel } from '../utils/summary';
import { generateId } from '../utils/uuid';
import { AlreadyOnShelfDialog } from '../components/AlreadyOnShelfDialog';
import { Chips, type ChipOption } from '../components/Chips';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { LanguageSelect } from '../components/LanguageSelect';
import { StarRatingInput } from '../components/StarRating';
import { TitlePicker } from '../components/TitlePicker';

const TYPE_OPTIONS: readonly ChipOption<EntryType>[] = [
  { value: 'movie', label: 'Movie' },
  { value: 'tv', label: 'TV Series' },
  { value: 'book', label: 'Book' },
];

export interface DuplicateFormChanges {
  rating: boolean;
  remarks: boolean;
  watchedLanguage: boolean;
  rewatchable: boolean;
  consumedAt: boolean;
}

interface RecordPageProps {
  initialType: EntryType;
  editingEntry: Entry | null;
  wishlistPrefill?: WishlistItem | null;
  removeMatchingWishlistOnEdit?: boolean;
  wishlistItems: WishlistItem[];
  todayISO: string;
  isDark: boolean;
  isOnline: boolean;
  onSave: (entry: Entry, isEdit: boolean, wishlistIdsToRemove?: string[]) => Promise<void>;
  onCancel: () => void;
  onViewRecordedEntry: (entryId: string) => void;
  onUpdateExistingFromDuplicate: (
    existingEntry: Entry,
    incomingDraft: Entry,
    changes: DuplicateFormChanges,
    wishlistPrefill: WishlistItem | null
  ) => void;
  registerCloseGuard: (guard: () => void) => void;
}

function buildInitialDetails(
  editingEntry: Entry | null,
  wishlistPrefill: WishlistItem | null
): EntryDetails | null {
  const sourceItem = editingEntry ?? (wishlistPrefill && isWishlistItemLinked(wishlistPrefill) ? wishlistPrefill : null);
  if (!sourceItem) return null;

  return {
    posterUrl: sourceItem.posterUrl,
    releaseYear: sourceItem.releaseYear,
    creator: sourceItem.creator,
    runtimeMinutes: sourceItem.runtimeMinutes,
    totalSeasons: sourceItem.totalSeasons,
    totalEpisodes: sourceItem.totalEpisodes,
    pageCount: sourceItem.pageCount,
    languages: sourceItem.languages,
    imdbId: sourceItem.imdbId,
    plot: sourceItem.plot,
    director: sourceItem.director,
    writers: sourceItem.writers,
    actors: sourceItem.actors,
    genres: sourceItem.genres,
    imdbRating: sourceItem.imdbRating,
    imdbVotes: sourceItem.imdbVotes,
    description: sourceItem.description,
    publisher: sourceItem.publisher,
    isbn: sourceItem.isbn,
    coverId: sourceItem.coverId,
    coverEditionKey: sourceItem.coverEditionKey,
    subjects: sourceItem.subjects,
    olRating: sourceItem.olRating,
    olRatingCount: sourceItem.olRatingCount,
    authors: sourceItem.authors,
    olWorkKey: sourceItem.olWorkKey,
    metaTitle: sourceItem.metaTitle,
  };
}

export function RecordPage({
  initialType,
  editingEntry,
  wishlistPrefill = null,
  removeMatchingWishlistOnEdit = false,
  wishlistItems,
  todayISO,
  isDark,
  isOnline,
  onSave,
  onCancel,
  onViewRecordedEntry,
  onUpdateExistingFromDuplicate,
  registerCloseGuard,
}: RecordPageProps) {
  const isEditing = editingEntry !== null;
  const omdbStatus = useOmdbStatus();
  const isPrefillLinked = Boolean(wishlistPrefill && isWishlistItemLinked(wishlistPrefill));
  const initialLinkedSource = editingEntry ?? (isPrefillLinked ? wishlistPrefill : null);

  const [type, setType] = useState<EntryType>(
    editingEntry?.type ?? wishlistPrefill?.type ?? initialType
  );
  const [title, setTitle] = useState<string>(
    editingEntry?.title ?? wishlistPrefill?.title ?? ''
  );
  const [posterUrl, setPosterUrl] = useState<string | undefined>(
    initialLinkedSource?.posterUrl
  );
  const [externalId, setExternalId] = useState<string>(
    initialLinkedSource?.externalId ?? ''
  );
  const [source, setSource] = useState<EntrySource>(
    initialLinkedSource?.source ?? 'manual'
  );
  const [linkState, setLinkState] = useState<LinkState>(
    editingEntry?.linkState ??
      (isPrefillLinked ? wishlistPrefill?.linkState ?? 'picked' : 'none')
  );
  const [metaTitle, setMetaTitle] = useState<string | undefined>(
    initialLinkedSource?.metaTitle
  );
  const [isSample, setIsSample] = useState<boolean>(
    Boolean(editingEntry && isSampleItem(editingEntry))
  );
  const [releaseYear, setReleaseYear] = useState<string | undefined>(
    initialLinkedSource?.releaseYear
  );
  const [creator, setCreator] = useState<string | undefined>(
    initialLinkedSource?.creator
  );
  const [rating, setRating] = useState<number>(editingEntry?.rating ?? 0);
  const [rewatchable, setRewatchable] = useState<boolean>(editingEntry?.rewatchable ?? false);
  const [watchedLanguage, setWatchedLanguage] = useState<string>(
    editingEntry?.watchedLanguage ??
      editingEntry?.languages?.[0] ??
      (isPrefillLinked ? wishlistPrefill?.languages?.[0] ?? '' : '')
  );
  const [consumedAt, setConsumedAt] = useState<string>(editingEntry?.consumedAt ?? todayISO);
  const [remarks, setRemarks] = useState<string>(editingEntry?.remarks ?? '');

  // Stored rich metadata (fetched automatically, never asks for runtime)
  const [titleLanguages, setTitleLanguages] = useState<string[]>(
    initialLinkedSource?.languages ?? []
  );
  const [fetchedDetails, setFetchedDetails] = useState<EntryDetails | null>(() =>
    buildInitialDetails(editingEntry, wishlistPrefill)
  );

  // TV seasons state
  const [totalSeasons, setTotalSeasons] = useState<number | undefined>(
    initialLinkedSource?.totalSeasons
  );
  const [watchedSeasons, setWatchedSeasons] = useState<number[]>(
    editingEntry?.watchedSeasons ? [...editingEntry.watchedSeasons].sort((a, b) => a - b) : []
  );
  const [manualSeasonCount, setManualSeasonCount] = useState<number>(
    initialLinkedSource?.totalSeasons ??
      (editingEntry?.watchedSeasons?.length
        ? Math.max(...editingEntry.watchedSeasons)
        : 1)
  );
  const [loadingSeasons, setLoadingSeasons] = useState<boolean>(false);

  // TitlePicker search control refs
  const skipNextSearchRef = useRef<boolean>(Boolean(editingEntry) || isPrefillLinked);
  const immediateSearchRef = useRef<boolean>(Boolean(wishlistPrefill) && !isPrefillLinked);
  const userTouchedLanguageRef = useRef<boolean>(Boolean(editingEntry?.watchedLanguage));

  // Wishlist banners & auto-remove switch
  const [wishlistBannerVisible, setWishlistBannerVisible] = useState<boolean>(
    Boolean(wishlistPrefill)
  );
  const [removeFromWishlist, setRemoveFromWishlist] = useState<boolean>(true);

  // Validation & dialog state
  const [validationErrors, setValidationErrors] = useState<{
    title?: string;
    rating?: string;
    seasons?: string;
    consumedAt?: string;
  }>({});
  const [saving, setSaving] = useState(false);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
  const [sameYearMatch, setSameYearMatch] = useState<Entry | null>(null);
  const [otherYearMatches, setOtherYearMatches] = useState<Entry[]>([]);
  const [pendingDuplicate, setPendingDuplicate] = useState<{
    existing: Entry;
    draft: Entry;
    changes: DuplicateFormChanges;
  } | null>(null);
  const entryMatchSeqRef = useRef(0);

  const initialSnapshot = useMemo(
    () => ({
      type: editingEntry?.type ?? wishlistPrefill?.type ?? initialType,
      title: editingEntry?.title ?? wishlistPrefill?.title ?? '',
      rating: editingEntry?.rating ?? 0,
      rewatchable: editingEntry?.rewatchable ?? false,
      watchedLanguage:
        editingEntry?.watchedLanguage ??
        editingEntry?.languages?.[0] ??
        (isPrefillLinked ? wishlistPrefill?.languages?.[0] ?? '' : ''),
      consumedAt: editingEntry?.consumedAt ?? todayISO,
      remarks: editingEntry?.remarks ?? '',
      posterUrl: initialLinkedSource?.posterUrl ?? '',
      watchedSeasonsKey: (editingEntry?.watchedSeasons ?? [])
        .slice()
        .sort((a, b) => a - b)
        .join(','),
    }),
    [editingEntry, wishlistPrefill, initialType, todayISO, isPrefillLinked, initialLinkedSource]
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
    if (pendingDuplicate) {
      setPendingDuplicate(null);
      return;
    }
    if (discardDialogOpen) {
      setDiscardDialogOpen(false);
      return;
    }
    if (hasUnsavedChanges) {
      setDiscardDialogOpen(true);
      return;
    }
    onCancel();
  };

  useEffect(() => {
    registerCloseGuard(attemptClose);
  });

  // Live check for matching wishlist items (new entries only)
  const matchingWishlistItems = useMemo(() => {
    if (isEditing) return [];
    const trimmed = title.trim();
    if (!trimmed) return [];
    return findMatchingWishlistItems(
      {
        type,
        title: trimmed,
        releaseYear,
        imdbId: fetchedDetails?.imdbId,
        olWorkKey: fetchedDetails?.olWorkKey,
      },
      wishlistItems
    );
  }, [
    isEditing,
    type,
    title,
    releaseYear,
    fetchedDetails?.imdbId,
    fetchedDetails?.olWorkKey,
    wishlistItems,
  ]);

  const selectedYear = consumedAt ? getEntryYear(consumedAt) : getEntryYear(todayISO);

  // Live local-only duplicate check against all recorded entries (new entries only, always fresh from DB)
  useEffect(() => {
    if (isEditing) {
      setSameYearMatch(null);
      setOtherYearMatches([]);
      return;
    }

    const seq = entryMatchSeqRef.current + 1;
    entryMatchSeqRef.current = seq;
    const trimmed = title.trim();
    const imdbId = type !== 'book' ? fetchedDetails?.imdbId : undefined;
    const olWorkKey = type === 'book' ? fetchedDetails?.olWorkKey : undefined;

    if (!trimmed && !imdbId && !olWorkKey) {
      setSameYearMatch(null);
      setOtherYearMatches([]);
      return;
    }

    const candidate = {
      type,
      title: trimmed,
      releaseYear,
      imdbId,
      olWorkKey,
    };

    let cancelled = false;
    void Promise.all([
      findSameYearDuplicate(candidate, selectedYear),
      findOtherYearMatches(candidate, selectedYear),
    ])
      .then(([same, others]) => {
        if (!cancelled && entryMatchSeqRef.current === seq) {
          setSameYearMatch(same);
          setOtherYearMatches(others);
        }
      })
      .catch(() => {
        if (!cancelled && entryMatchSeqRef.current === seq) {
          setSameYearMatch(null);
          setOtherYearMatches([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    isEditing,
    type,
    title,
    releaseYear,
    fetchedDetails?.imdbId,
    fetchedDetails?.olWorkKey,
    selectedYear,
  ]);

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
      metaTitle: details.metaTitle ?? details.title ?? prev?.metaTitle,
    }));

    if (details.metaTitle ?? details.title) {
      setMetaTitle(details.metaTitle ?? details.title);
    }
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

  // For linked wishlist prefills, silently hydrate any missing details from local cache (zero network cost)
  useEffect(() => {
    if (!isPrefillLinked || !wishlistPrefill) return;
    let active = true;

    const hydrateFromCache = async () => {
      if (wishlistPrefill.type === 'book' && wishlistPrefill.olWorkKey) {
        const cached = await getCachedBookDetails(wishlistPrefill.olWorkKey);
        if (active && cached) applyFetchedDetails(cached);
      } else if (wishlistPrefill.type !== 'book' && wishlistPrefill.imdbId) {
        const cached = await getCachedOmdbDetails(wishlistPrefill.imdbId);
        if (active && cached) applyFetchedDetails(cached);
      }
    };

    void hydrateFromCache();
    return () => {
      active = false;
    };
    // Only run once when opening the prefilled Record page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When editing an existing TV series (or linked wishlist TV item) with an imdbId and missing totalSeasons, fetch from OMDb (cached)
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

  const handleTypeChange = (nextType: EntryType) => {
    if (nextType === type) return;
    if (wishlistPrefill && !isPrefillLinked) {
      immediateSearchRef.current = true;
    }
    setType(nextType);
    setPosterUrl(undefined);
    setExternalId('');
    setSource('manual');
    setLinkState('none');
    setMetaTitle(undefined);
    setReleaseYear(undefined);
    setCreator(undefined);
    setFetchedDetails(null);
    setTitleLanguages([]);
    userTouchedLanguageRef.current = false;
    setWatchedLanguage('');
    setTotalSeasons(undefined);
    setWatchedSeasons([]);
    setManualSeasonCount(1);
    setValidationErrors((prev) => ({ ...prev, seasons: undefined }));
  };

  const handleTitleChange = (nextValue: string) => {
    setTitle(nextValue);
    setValidationErrors((prev) => ({ ...prev, title: undefined }));
    if (source !== 'manual') {
      setSource('manual');
      setLinkState('none');
      setMetaTitle(undefined);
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
    userTouchedLanguageRef.current = false;
    const resolvedExternalId =
      item.source === 'omdb' ? item.imdbId ?? item.externalId : item.externalId;

    setTitle(item.title);
    setPosterUrl(normalizePosterUrl(item.posterUrl));
    setExternalId(resolvedExternalId);
    setSource(item.source);
    setLinkState('picked');
    setMetaTitle(item.title);
    setIsSample(false);
    setReleaseYear(item.releaseYear);
    setCreator(item.creator);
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
      metaTitle: item.title,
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
    setLinkState('none');
    setMetaTitle(undefined);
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
            {
              imdbId: merged.imdbId,
              olWorkKey: merged.olWorkKey,
              author: merged.authors?.[0] ?? creator,
            }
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
              metaTitle: latest.metaTitle ?? latest.title ?? merged.metaTitle,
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
        linkState:
          finalSource === 'manual'
            ? linkState === 'unresolved'
              ? 'unresolved'
              : 'none'
            : linkState === 'none'
              ? 'picked'
              : linkState,
        metaTitle: finalSource === 'manual' ? undefined : merged.metaTitle ?? metaTitle,
        isSample: isSample ? true : undefined,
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
          type === 'tv' ? watchedSeasons.slice().sort((a, b) => a - b) : undefined,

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

      // Save-time duplicate check for new entries (always fresh from IndexedDB)
      if (!isEditing) {
        const entryYear = getEntryYear(entry.consumedAt);
        const dup = await findSameYearDuplicate(
          {
            type: entry.type,
            title: entry.title,
            releaseYear: entry.releaseYear,
            imdbId: entry.imdbId,
            olWorkKey: entry.olWorkKey,
          },
          entryYear
        );
        if (dup) {
          setPendingDuplicate({
            existing: dup,
            draft: entry,
            changes: {
              rating: rating >= 1 && rating <= 5,
              remarks: remarks.trim().length > 0,
              watchedLanguage:
                userTouchedLanguageRef.current && watchedLanguage.trim().length > 0,
              rewatchable: rewatchable !== false,
              consumedAt: consumedAt !== todayISO,
            },
          });
          return;
        }
      }

      // Deduplicate wishlist IDs to remove (atomic transaction with entry save)
      let idsToRemove: string[] = [];
      const shouldRemoveWishlist =
        (!isEditing && removeFromWishlist) ||
        (isEditing && (Boolean(wishlistPrefill) || removeMatchingWishlistOnEdit));

      if (shouldRemoveWishlist) {
        const idSet = new Set<string>();
        if (wishlistPrefill) idSet.add(wishlistPrefill.id);
        if (!isEditing || removeMatchingWishlistOnEdit) {
          for (const match of findMatchingWishlistItems(
            {
              type: entry.type,
              title: entry.title,
              releaseYear: entry.releaseYear,
              imdbId: entry.imdbId,
              olWorkKey: entry.olWorkKey,
            },
            wishlistItems
          )) {
            idSet.add(match.id);
          }
        }
        idsToRemove = Array.from(idSet);
      }

      await onSave(entry, isEditing, idsToRemove);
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
  const primaryMatch = matchingWishlistItems[0];
  const extraMatchCount = Math.max(0, matchingWishlistItems.length - 1);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center bg-canvas text-ink dark:bg-canvas-dark dark:text-ink-dark"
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
            {wishlistPrefill && wishlistBannerVisible && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-2xl border border-accent/25 bg-accent-soft/75 px-3.5 py-2.5 text-[13px] leading-[1.4] text-ink dark:border-accent-dark/30 dark:bg-accent-dark-soft/75 dark:text-ink-dark"
              >
                <Heart
                  className="mt-0.5 h-4 w-4 shrink-0 fill-accent text-accent dark:fill-accent-dark dark:text-accent-dark"
                  aria-hidden="true"
                />
                <p className="flex-1">
                  From your wishlist: saving will remove it from the wishlist.
                </p>
                <button
                  type="button"
                  onClick={() => setWishlistBannerVisible(false)}
                  aria-label="Dismiss notice"
                  className="-my-1 -mr-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-black/5 hover:text-ink dark:text-ink-muted-dark dark:hover:bg-white/10 dark:hover:text-ink-dark"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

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

            {/* 3. Name with shared TitlePicker + live wishlist match banner */}
            <div className="flex flex-col gap-2.5">
              {type !== 'book' && omdbStatus.kind !== 'ok' && omdbStatus.message && (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-start gap-2.5 rounded-2xl border border-[#E2C2BE] bg-[#F6ECE9] px-3.5 py-2.5 text-[13px] font-medium leading-[1.4] text-[#8E3830] dark:border-[#5C3A36] dark:bg-[#332321] dark:text-[#EDABA5]"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <p className="min-w-0 flex-1">{omdbStatus.message}</p>
                </div>
              )}

              <TitlePicker
                inputId="entry-title-input"
                label="Name"
                type={type}
                title={title}
                source={source}
                externalId={externalId}
                posterUrl={posterUrl}
                releaseYear={releaseYear}
                creator={creator}
                bookMeta={{
                  coverId: fetchedDetails?.coverId,
                  coverEditionKey: fetchedDetails?.coverEditionKey,
                  isbn: fetchedDetails?.isbn,
                }}
                placeholder={namePlaceholder}
                error={validationErrors.title}
                isDark={isDark}
                isOnline={isOnline}
                hideOmdbStatusBanner
                skipNextSearchRef={skipNextSearchRef}
                immediateSearchRef={immediateSearchRef}
                onTitleChange={handleTitleChange}
                onSelectSuggestion={handleSelectSuggestion}
                onClearMatch={handleClearMatch}
              />

              {/* Live same-year duplicate banner (amber) */}
              {!isEditing &&
                sameYearMatch &&
                (() => {
                  const matchYear = extractMatchYear(sameYearMatch.releaseYear);
                  const yearPart = matchYear ? ` (${matchYear})` : '';
                  const verb = sameYearMatch.type === 'book' ? 'read on' : 'watched on';
                  const starWord = sameYearMatch.rating === 1 ? 'star' : 'stars';

                  return (
                    <div
                      role="status"
                      aria-live="polite"
                      className="flex items-start gap-2.5 rounded-2xl border border-[#DFC99B] bg-[#FBF4E4] px-3.5 py-3 text-[13px] leading-[1.45] text-[#5C4415] dark:border-[#5C4B2A] dark:bg-[#2B2416] dark:text-[#EAD39C]"
                    >
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#9A6B16] dark:text-[#D9AE5A]"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="break-words">
                          You already recorded this in {selectedYear}: {sameYearMatch.title}
                          {yearPart}, {verb} {formatLongDate(sameYearMatch.consumedAt)}, rated{' '}
                          {sameYearMatch.rating} {starWord}. Saving will ask whether to update it.
                        </p>
                        <button
                          type="button"
                          onClick={() => onViewRecordedEntry(sameYearMatch.id)}
                          className="mt-1 inline-flex min-h-[48px] items-center rounded-xl px-1 text-[13px] font-semibold text-[#7A520B] underline underline-offset-2 transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A6B16] dark:text-[#E8C476] dark:focus-visible:outline-[#D9AE5A]"
                        >
                          View entry
                        </button>
                      </div>
                    </div>
                  );
                })()}

              {/* Live other-year match banner (calm neutral rewatch / re-read notice) */}
              {!isEditing &&
                !sameYearMatch &&
                otherYearMatches.length > 0 &&
                (() => {
                  const latestOther = otherYearMatches[0];
                  const otherYear = getEntryYear(latestOther.consumedAt);
                  const starWord = latestOther.rating === 1 ? 'star' : 'stars';
                  const repeatWord = type === 'book' ? 're-read' : 'rewatch';

                  return (
                    <div
                      role="status"
                      aria-live="polite"
                      className="flex items-start gap-2.5 rounded-2xl border border-hairline bg-surface-muted/65 px-3.5 py-3 text-[13px] leading-[1.45] text-ink dark:border-hairline-dark dark:bg-surface-muted-dark/55 dark:text-ink-dark"
                    >
                      <History
                        className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted dark:text-ink-muted-dark"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      <p className="min-w-0 flex-1 break-words">
                        You recorded this in {otherYear} (rated {latestOther.rating} {starWord}).
                        Saving adds a new entry for {selectedYear}, like a {repeatWord}.
                      </p>
                    </div>
                  );
                })()}

              {!isEditing && primaryMatch && (
                <div
                  role="status"
                  className="flex flex-col gap-2.5 rounded-2xl border border-accent/25 bg-accent-soft/75 px-3.5 py-3 text-[13px] leading-[1.45] text-ink dark:border-accent-dark/30 dark:bg-accent-dark-soft/75 dark:text-ink-dark"
                >
                  <div className="flex items-start gap-2.5">
                    <Heart
                      className="mt-0.5 h-4 w-4 shrink-0 fill-accent text-accent dark:fill-accent-dark dark:text-accent-dark"
                      aria-hidden="true"
                    />
                    <p className="flex-1">
                      This is on your wishlist (added {formatShortDate(primaryMatch.recordedAt)},
                      priority {getPriorityConfig(primaryMatch.priority).label}
                      {extraMatchCount > 0 ? ` · +${extraMatchCount} more` : ''}).{' '}
                      {removeFromWishlist
                        ? 'Saving will remove it from the wishlist.'
                        : 'It will stay on your wishlist.'}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 border-t border-accent/15 pt-2 dark:border-accent-dark/20">
                    <span className="text-[12px] font-medium text-ink dark:text-ink-dark">
                      Remove from wishlist when saved
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={removeFromWishlist}
                      aria-label="Remove from wishlist when saved"
                      onClick={() => setRemoveFromWishlist((prev) => !prev)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:focus-visible:outline-accent-dark ${
                        removeFromWishlist
                          ? 'bg-accent dark:bg-accent-dark'
                          : 'bg-[#CFC8BC] dark:bg-[#46413A]'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                          removeFromWishlist ? 'translate-x-5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 4. Impact rating */}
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

      <AlreadyOnShelfDialog
        open={pendingDuplicate !== null}
        existingEntry={pendingDuplicate?.existing ?? null}
        onUpdate={() => {
          if (!pendingDuplicate) return;
          const { existing, draft, changes } = pendingDuplicate;
          setPendingDuplicate(null);
          onUpdateExistingFromDuplicate(existing, draft, changes, wishlistPrefill);
        }}
        onCancel={() => setPendingDuplicate(null)}
      />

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
