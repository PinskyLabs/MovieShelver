import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCircle2, Trash2, X } from 'lucide-react';
import { fetchEntryDetails } from '../api/suggestions';
import {
  CONFIG,
  DEFAULT_WISHLIST_PRIORITY_ID,
  PRIORITIES,
} from '../config';
import { findMatchingEntriesInDb } from '../db';
import type {
  Entry,
  EntryDetails,
  EntrySource,
  EntryType,
  LinkState,
  Suggestion,
  WishlistItem,
} from '../types';
import { formatLongDate } from '../utils/date';
import { normalizePosterUrl } from '../utils/format';
import { isSampleItem, isUnresolvedItem } from '../utils/linkState';
import { extractMatchYear, isWishlistItemLinked } from '../utils/match';
import { generateId } from '../utils/uuid';
import { Chips, type ChipOption } from './Chips';
import { ConfirmDialog } from './ConfirmDialog';
import { PageHeader, useScrollShadow } from './PageHeader';
import { TitlePicker } from './TitlePicker';

const TYPE_OPTIONS: readonly ChipOption<EntryType>[] = [
  { value: 'movie', label: 'Movie' },
  { value: 'tv', label: 'TV Series' },
  { value: 'book', label: 'Book' },
];

function extractDetailsFromItem(item: WishlistItem | null): EntryDetails | null {
  if (!item) return null;
  if (!isWishlistItemLinked(item) && !item.plot && !item.description && !item.posterUrl) {
    return null;
  }
  return {
    posterUrl: item.posterUrl,
    releaseYear: item.releaseYear,
    creator: item.creator,
    runtimeMinutes: item.runtimeMinutes,
    totalSeasons: item.totalSeasons,
    totalEpisodes: item.totalEpisodes,
    pageCount: item.pageCount,
    languages: item.languages,
    imdbId: item.imdbId,
    plot: item.plot,
    director: item.director,
    writers: item.writers,
    actors: item.actors,
    genres: item.genres,
    imdbRating: item.imdbRating,
    imdbVotes: item.imdbVotes,
    description: item.description,
    publisher: item.publisher,
    isbn: item.isbn,
    coverId: item.coverId,
    coverEditionKey: item.coverEditionKey,
    subjects: item.subjects,
    olRating: item.olRating,
    olRatingCount: item.olRatingCount,
    authors: item.authors,
    olWorkKey: item.olWorkKey,
    metaTitle: item.metaTitle,
  };
}

function mergeDetails(prev: EntryDetails | null, next: EntryDetails): EntryDetails {
  return {
    ...prev,
    ...next,
    posterUrl: next.posterUrl ?? prev?.posterUrl,
    releaseYear: next.releaseYear ?? prev?.releaseYear,
    creator: next.creator ?? prev?.creator,
    runtimeMinutes: next.runtimeMinutes ?? prev?.runtimeMinutes,
    totalSeasons: next.totalSeasons ?? prev?.totalSeasons,
    totalEpisodes: next.totalEpisodes ?? prev?.totalEpisodes,
    pageCount: next.pageCount ?? prev?.pageCount,
    languages: next.languages && next.languages.length > 0 ? next.languages : prev?.languages,
    imdbId: next.imdbId ?? prev?.imdbId,
    plot: next.plot ?? prev?.plot,
    director: next.director ?? prev?.director,
    writers: next.writers ?? prev?.writers,
    actors: next.actors ?? prev?.actors,
    genres: next.genres ?? prev?.genres,
    imdbRating: next.imdbRating ?? prev?.imdbRating,
    imdbVotes: next.imdbVotes ?? prev?.imdbVotes,
    description: next.description ?? prev?.description,
    publisher: next.publisher ?? prev?.publisher,
    isbn: next.isbn ?? prev?.isbn,
    coverId: next.coverId ?? prev?.coverId,
    coverEditionKey: next.coverEditionKey ?? prev?.coverEditionKey,
    subjects: next.subjects ?? prev?.subjects,
    olRating: next.olRating ?? prev?.olRating,
    olRatingCount: next.olRatingCount ?? prev?.olRatingCount,
    authors: next.authors ?? prev?.authors,
    olWorkKey: next.olWorkKey ?? prev?.olWorkKey,
    metaTitle: next.metaTitle ?? next.title ?? prev?.metaTitle,
  };
}

interface WishlistFormPageProps {
  editingItem: WishlistItem | null;
  todayISO: string;
  isDark: boolean;
  isOnline: boolean;
  focusPickerOnOpen?: boolean;
  onSave: (item: WishlistItem, isEdit: boolean) => Promise<void>;
  onRecordIt: (item: WishlistItem) => void;
  onViewRecordedEntry: (entryId: string) => void;
  onDelete: (id: string) => Promise<void>;
  onCancel: () => void;
  registerCloseGuard: (guard: () => void) => void;
}

export function WishlistFormPage({
  editingItem,
  todayISO,
  isDark,
  isOnline,
  focusPickerOnOpen = false,
  onSave,
  onRecordIt,
  onViewRecordedEntry,
  onDelete,
  onCancel,
  registerCloseGuard,
}: WishlistFormPageProps) {
  const isEditing = editingItem !== null;
  const { scrolled, onScroll } = useScrollShadow();

  const [type, setType] = useState<EntryType>(editingItem?.type ?? 'movie');
  const [title, setTitle] = useState<string>(editingItem?.title ?? '');
  const [priority, setPriority] = useState<string>(
    editingItem?.priority ?? DEFAULT_WISHLIST_PRIORITY_ID
  );
  const recordedAt = editingItem?.recordedAt ?? todayISO;

  // Linked metadata state (mirrors RecordPage)
  const [posterUrl, setPosterUrl] = useState<string | undefined>(editingItem?.posterUrl);
  const [externalId, setExternalId] = useState<string>(editingItem?.externalId ?? '');
  const [source, setSource] = useState<EntrySource>(editingItem?.source ?? 'manual');
  const [linkState, setLinkState] = useState<LinkState>(editingItem?.linkState ?? 'none');
  const [metaTitle, setMetaTitle] = useState<string | undefined>(editingItem?.metaTitle);
  const [pickedNewSuggestion, setPickedNewSuggestion] = useState<boolean>(false);
  const [releaseYear, setReleaseYear] = useState<string | undefined>(editingItem?.releaseYear);
  const [creator, setCreator] = useState<string | undefined>(editingItem?.creator);
  const [fetchedDetails, setFetchedDetails] = useState<EntryDetails | null>(() =>
    extractDetailsFromItem(editingItem)
  );
  const [loadingDetails, setLoadingDetails] = useState(false);

  const skipNextSearchRef = useRef<boolean>(Boolean(editingItem) && !focusPickerOnOpen);
  const immediateSearchRef = useRef<boolean>(Boolean(focusPickerOnOpen && editingItem?.title));
  const detailFetchSeqRef = useRef<number>(0);

  const [titleError, setTitleError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [matchingEntries, setMatchingEntries] = useState<Entry[]>([]);
  const matchSeqRef = useRef(0);

  // Live local-only duplicate check against all recorded entries (no network calls)
  useEffect(() => {
    const seq = matchSeqRef.current + 1;
    matchSeqRef.current = seq;
    const trimmed = title.trim();
    const imdbId = type !== 'book' ? fetchedDetails?.imdbId : undefined;
    const olWorkKey = type === 'book' ? fetchedDetails?.olWorkKey : undefined;

    if (!trimmed && !imdbId && !olWorkKey) {
      setMatchingEntries([]);
      return;
    }

    let cancelled = false;
    void findMatchingEntriesInDb(
      {
        type,
        title: trimmed,
        releaseYear,
        imdbId,
        olWorkKey,
      },
      editingItem?.id
    )
      .then((matches) => {
        if (!cancelled && matchSeqRef.current === seq) {
          setMatchingEntries(matches);
        }
      })
      .catch(() => {
        if (!cancelled && matchSeqRef.current === seq) {
          setMatchingEntries([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [type, title, releaseYear, fetchedDetails?.imdbId, fetchedDetails?.olWorkKey, editingItem?.id]);

  const primaryMatch = matchingEntries[0] ?? null;
  const extraMatchCount = Math.max(0, matchingEntries.length - 1);

  const initialSnapshot = useMemo(
    () => ({
      type: editingItem?.type ?? 'movie',
      title: editingItem?.title ?? '',
      priority: editingItem?.priority ?? DEFAULT_WISHLIST_PRIORITY_ID,
      source: editingItem?.source ?? 'manual',
      externalId: editingItem?.externalId ?? '',
      posterUrl: editingItem?.posterUrl ?? '',
    }),
    [editingItem]
  );

  const hasUnsavedChanges =
    type !== initialSnapshot.type ||
    title.trim() !== initialSnapshot.title.trim() ||
    priority !== initialSnapshot.priority ||
    source !== initialSnapshot.source ||
    externalId !== initialSnapshot.externalId ||
    (posterUrl ?? '') !== initialSnapshot.posterUrl;

  const attemptClose = () => {
    if (deleteDialogOpen) {
      setDeleteDialogOpen(false);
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

  const clearLinkedState = () => {
    detailFetchSeqRef.current += 1;
    setLoadingDetails(false);
    setPosterUrl(undefined);
    setExternalId('');
    setSource('manual');
    setLinkState('none');
    setMetaTitle(undefined);
    setPickedNewSuggestion(false);
    setReleaseYear(undefined);
    setCreator(undefined);
    setFetchedDetails(null);
  };

  const handleTypeChange = (nextType: EntryType) => {
    if (nextType === type) return;
    setType(nextType);
    clearLinkedState();
  };

  const handleTitleChange = (nextValue: string) => {
    setTitle(nextValue);
    if (titleError) setTitleError(null);
    if (source !== 'manual') {
      clearLinkedState();
    }
  };

  const applyDetails = (details: EntryDetails) => {
    setFetchedDetails((prev) => mergeDetails(prev, details));
    if (details.metaTitle ?? details.title) {
      setMetaTitle(details.metaTitle ?? details.title);
    }
    if (details.imdbId) setExternalId(details.imdbId);
    if (details.posterUrl) setPosterUrl((prev) => details.posterUrl ?? prev);
    if (details.releaseYear) setReleaseYear(details.releaseYear);
    if (details.creator) setCreator((prev) => prev ?? details.creator);
  };

  const handleSelectSuggestion = (item: Suggestion) => {
    const resolvedExternalId =
      item.source === 'omdb' ? item.imdbId ?? item.externalId : item.externalId;
    const normalizedPoster = normalizePosterUrl(item.posterUrl);
    const seq = detailFetchSeqRef.current + 1;
    detailFetchSeqRef.current = seq;

    setTitle(item.title);
    setPosterUrl(normalizedPoster);
    setExternalId(resolvedExternalId);
    setSource(item.source);
    setLinkState('picked');
    setMetaTitle(item.title);
    setPickedNewSuggestion(true);
    setReleaseYear(item.releaseYear);
    setCreator(item.creator);
    if (titleError) setTitleError(null);

    setFetchedDetails({
      posterUrl: normalizedPoster,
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

    // Fetch details once right when picking a suggestion (reuses IndexedDB cache)
    setLoadingDetails(true);
    void fetchEntryDetails(type, resolvedExternalId, item.title, undefined, item.releaseYear, {
      imdbId: item.imdbId,
      olWorkKey: item.olWorkKey,
      author: item.creator,
    })
      .then((details) => {
        if (detailFetchSeqRef.current !== seq) return;
        if (details) applyDetails(details);
      })
      .catch(() => {})
      .finally(() => {
        if (detailFetchSeqRef.current === seq) {
          setLoadingDetails(false);
        }
      });
  };

  const buildCurrentItem = (
    mergedDetails: EntryDetails | null,
    overrideTitle?: string
  ): WishlistItem => {
    const now = new Date().toISOString();
    const isLinked = source !== 'manual';
    const finalImdbId = isLinked && type !== 'book' ? mergedDetails?.imdbId : undefined;
    const finalSource: EntrySource = !isLinked
      ? 'manual'
      : type === 'book'
        ? source === 'openlibrary'
          ? 'openlibrary'
          : 'manual'
        : finalImdbId || source === 'omdb'
          ? 'omdb'
          : 'manual';
    const finalExternalId =
      finalSource === 'manual'
        ? undefined
        : type === 'book'
          ? externalId || (mergedDetails?.olWorkKey ? `ol-${mergedDetails.olWorkKey}` : undefined)
          : finalImdbId ?? (externalId || undefined);

    return {
      id: editingItem?.id ?? generateId(),
      type,
      title: (overrideTitle ?? title).trim(),
      priority,
      recordedAt,
      createdAt: editingItem?.createdAt ?? now,
      updatedAt: now,
      source: finalSource,
      externalId: finalExternalId,
      posterUrl:
        finalSource !== 'manual'
          ? normalizePosterUrl(mergedDetails?.posterUrl ?? posterUrl)
          : undefined,
      releaseYear: finalSource !== 'manual' ? mergedDetails?.releaseYear ?? releaseYear : undefined,
      creator: finalSource !== 'manual' ? mergedDetails?.creator ?? creator : undefined,
      runtimeMinutes:
        finalSource !== 'manual' && type !== 'book' ? mergedDetails?.runtimeMinutes : undefined,
      totalSeasons:
        finalSource !== 'manual' && type === 'tv' ? mergedDetails?.totalSeasons : undefined,
      totalEpisodes:
        finalSource !== 'manual' && type === 'tv' ? mergedDetails?.totalEpisodes : undefined,
      pageCount:
        finalSource !== 'manual' && type === 'book' ? mergedDetails?.pageCount : undefined,
      languages: finalSource !== 'manual' ? mergedDetails?.languages : undefined,

      // Movie & TV
      imdbId: finalImdbId,
      plot: finalSource !== 'manual' && type !== 'book' ? mergedDetails?.plot : undefined,
      director: finalSource !== 'manual' && type !== 'book' ? mergedDetails?.director : undefined,
      writers: finalSource !== 'manual' && type !== 'book' ? mergedDetails?.writers : undefined,
      actors: finalSource !== 'manual' && type !== 'book' ? mergedDetails?.actors : undefined,
      genres: finalSource !== 'manual' && type !== 'book' ? mergedDetails?.genres : undefined,
      imdbRating:
        finalSource !== 'manual' && type !== 'book' ? mergedDetails?.imdbRating : undefined,
      imdbVotes:
        finalSource !== 'manual' && type !== 'book' ? mergedDetails?.imdbVotes : undefined,

      // Book
      description:
        finalSource !== 'manual' && type === 'book' ? mergedDetails?.description : undefined,
      publisher:
        finalSource !== 'manual' && type === 'book' ? mergedDetails?.publisher : undefined,
      isbn: finalSource !== 'manual' && type === 'book' ? mergedDetails?.isbn : undefined,
      coverId: finalSource !== 'manual' && type === 'book' ? mergedDetails?.coverId : undefined,
      coverEditionKey:
        finalSource !== 'manual' && type === 'book' ? mergedDetails?.coverEditionKey : undefined,
      subjects:
        finalSource !== 'manual' && type === 'book'
          ? mergedDetails?.subjects?.slice(0, 5)
          : undefined,
      olRating: finalSource !== 'manual' && type === 'book' ? mergedDetails?.olRating : undefined,
      olRatingCount:
        finalSource !== 'manual' && type === 'book' ? mergedDetails?.olRatingCount : undefined,
      authors: finalSource !== 'manual' && type === 'book' ? mergedDetails?.authors : undefined,
      olWorkKey:
        finalSource !== 'manual' && type === 'book' ? mergedDetails?.olWorkKey : undefined,
      linkState: finalSource === 'manual' ? (linkState === 'unresolved' ? 'unresolved' : 'none') : linkState,
      metaTitle: finalSource !== 'manual' ? (mergedDetails?.metaTitle ?? metaTitle) : undefined,
      isSample: pickedNewSuggestion ? undefined : editingItem?.isSample,
    };
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setTitleError('Please enter a title.');
      return;
    }

    setSaving(true);
    try {
      let merged: EntryDetails | null = fetchedDetails ? { ...fetchedDetails } : null;

      const needsFetch =
        (pickedNewSuggestion ||
          (!isSampleItem(editingItem) && !isUnresolvedItem(editingItem))) &&
        source !== 'manual' &&
        externalId.trim().length > 0 &&
        (type === 'book'
          ? !merged?.description && !merged?.olRating && !merged?.publisher
          : !merged?.plot || !merged?.runtimeMinutes || (type === 'tv' && !merged?.totalSeasons));

      if (needsFetch) {
        try {
          const latest = await fetchEntryDetails(
            type,
            externalId,
            trimmedTitle,
            undefined,
            releaseYear,
            {
              imdbId: merged?.imdbId,
              olWorkKey: merged?.olWorkKey,
              author: merged?.authors?.[0] ?? creator,
            }
          );
          if (latest) {
            merged = mergeDetails(merged, latest);
          }
        } catch {
          // Never block saving if detail fetch fails
        }
      }

      await onSave(buildCurrentItem(merged, trimmedTitle), isEditing);
    } finally {
      setSaving(false);
    }
  };

  const titlePlaceholder =
    type === 'movie'
      ? 'Search or type a movie (e.g. Dune 2021)'
      : type === 'tv'
        ? 'Search or type a TV series title'
        : 'Search or type a book title';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center bg-canvas text-ink dark:bg-canvas-dark dark:text-ink-dark"
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'Edit wishlist item' : 'Add to wishlist'}
    >
      <div
        className="animate-page-up flex h-full w-full flex-col bg-canvas dark:bg-canvas-dark"
        style={{ maxWidth: `${CONFIG.MAX_APP_WIDTH_PX}px` }}
      >
        {/* Top bar */}
        <PageHeader
          scrolled={scrolled}
          className="flex items-center justify-between px-3 pt-2 pb-2"
        >
          <button
            type="button"
            onClick={attemptClose}
            aria-label="Cancel"
            className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>

          <h1 className="font-display text-[19px] font-semibold tracking-tight">
            {isEditing ? 'Edit wishlist item' : 'Add to wishlist'}
          </h1>

          <div className="w-[48px]" aria-hidden="true" />
        </PageHeader>

        {/* Form content */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div
            onScroll={onScroll}
            className="scroll-with-pinned-header min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
          >
          <div className="flex flex-col gap-6 px-5 pt-5 pb-6">
            {/* Prominent Record it action (edit mode only) */}
            {isEditing && editingItem && (
              <button
                type="button"
                onClick={() =>
                  onRecordIt(
                    buildCurrentItem(
                      fetchedDetails,
                      title.trim() || editingItem.title
                    )
                  )
                }
                className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#2F6E4E] px-4 text-[15px] font-semibold text-white shadow-[0_3px_12px_rgba(47,110,78,0.24)] transition-colors hover:bg-[#275C41] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2F6E4E] dark:bg-[#3A845E] dark:hover:bg-[#44966D] dark:shadow-[0_3px_12px_rgba(0,0,0,0.35)] dark:focus-visible:outline-[#5EB588]"
              >
                <Check className="h-[18px] w-[18px]" strokeWidth={2.5} aria-hidden="true" />
                <span>Record it</span>
              </button>
            )}

            {/* a. Type */}
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark">
                Type
              </span>
              <Chips
                options={TYPE_OPTIONS}
                value={type}
                onChange={handleTypeChange}
                ariaLabel="Wishlist item type"
                size="lg"
              />
            </div>

            {/* b. Shared TitlePicker (optional linking to OMDb / Open Library) */}
            <div className="flex flex-col gap-2.5">
              <TitlePicker
                inputId="wishlist-title-input"
                label="Title"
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
                placeholder={titlePlaceholder}
                error={titleError ?? undefined}
                isDark={isDark}
                isOnline={isOnline}
                autoFocus={!isEditing || focusPickerOnOpen}
                skipNextSearchRef={skipNextSearchRef}
                immediateSearchRef={immediateSearchRef}
                loadingMatchDetails={loadingDetails}
                onTitleChange={handleTitleChange}
                onSelectSuggestion={handleSelectSuggestion}
                onClearMatch={clearLinkedState}
              />

              {primaryMatch && (() => {
                const matchYear = extractMatchYear(primaryMatch.releaseYear);
                const yearPart = matchYear ? ` (${matchYear})` : '';
                const verb = primaryMatch.type === 'book' ? 'read on' : 'watched on';
                const starWord = primaryMatch.rating === 1 ? 'star' : 'stars';
                const repeatSentence = primaryMatch.rewatchable
                  ? primaryMatch.type === 'book'
                    ? ' You marked it re-readable, so adding it again is fine.'
                    : ' You marked it rewatchable, so adding it again is fine.'
                  : '';
                const moreSuffix = extraMatchCount > 0 ? ` (+${extraMatchCount} more)` : '';

                return (
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-start gap-2.5 rounded-2xl border border-[#DFC99B] bg-[#FBF4E4] px-3.5 py-3 text-[13px] leading-[1.45] text-[#5C4415] dark:border-[#5C4B2A] dark:bg-[#2B2416] dark:text-[#EAD39C]"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#9A6B16] dark:text-[#D9AE5A]"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="break-words">
                        You already recorded this: {primaryMatch.title}
                        {yearPart}, {verb} {formatLongDate(primaryMatch.consumedAt)}, rated{' '}
                        {primaryMatch.rating} {starWord}.{repeatSentence}
                        {moreSuffix}
                      </p>
                      <button
                        type="button"
                        onClick={() => onViewRecordedEntry(primaryMatch.id)}
                        className="mt-1.5 inline-flex items-center text-[12.5px] font-semibold text-[#7A520B] underline underline-offset-2 transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A6B16] dark:text-[#E8C476] dark:focus-visible:outline-[#D9AE5A]"
                      >
                        View entry
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* c. Priority chips with colored dots */}
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark">
                Priority
              </span>
              <div
                role="radiogroup"
                aria-label="Priority"
                className="flex flex-wrap gap-2"
              >
                {PRIORITIES.map((option) => {
                  const selected = priority === option.id;
                  const dotColor = isDark ? option.darkColor : option.color;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setPriority(option.id)}
                      className={`inline-flex min-h-[46px] items-center gap-2 rounded-full border px-4 text-[14px] font-medium transition-all duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:focus-visible:outline-accent-dark ${
                        selected
                          ? 'bg-surface shadow-[0_1px_4px_rgba(31,29,26,0.1)] dark:bg-[#2C2823]'
                          : 'border-hairline bg-surface-muted/60 text-ink-muted hover:text-ink dark:border-hairline-dark dark:bg-surface-muted-dark/55 dark:text-ink-muted-dark dark:hover:text-ink-dark'
                      }`}
                      style={
                        selected
                          ? {
                              borderColor: dotColor,
                              color: dotColor,
                            }
                          : undefined
                      }
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: dotColor }}
                      />
                      <span>{option.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* d. Date of recording (read-only, greyed out) */}
            <div className="flex flex-col gap-2">
              <label
                htmlFor="wishlist-date-readonly"
                className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark"
              >
                Date of recording
              </label>
              <input
                id="wishlist-date-readonly"
                type="text"
                readOnly
                disabled
                value={formatLongDate(recordedAt)}
                aria-readonly="true"
                className="min-h-[50px] w-full cursor-not-allowed rounded-2xl border border-hairline bg-surface-muted/80 px-4 text-[15px] tabular-nums text-ink-muted dark:border-hairline-dark dark:bg-surface-muted-dark/70 dark:text-ink-muted-dark"
              />
            </div>

            {/* Delete action (edit mode only) */}
            {isEditing && editingItem && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteDialogOpen(true)}
                  className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl border border-[#DFC0BC] bg-[#F7EAE8]/70 px-4 text-[15px] font-medium text-[#A63D34] transition-colors hover:bg-[#F7EAE8] active:scale-[0.98] dark:border-[#4A2E2B] dark:bg-[#2F201E]/70 dark:text-[#E68A82] dark:hover:bg-[#3A2623]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Delete from wishlist</span>
                </button>
              </div>
            )}
          </div>
          <div aria-hidden="true" className="h-4 shrink-0" />
          </div>

          {/* Sticky Save / Cancel bar */}
          <div className="shrink-0 border-t border-hairline bg-canvas/95 px-5 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-sm dark:border-hairline-dark dark:bg-canvas-dark/95">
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
                {saving ? 'Saving…' : primaryMatch ? 'Add anyway' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Unsaved changes confirmation */}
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

      {/* Delete confirmation */}
      <ConfirmDialog
        open={deleteDialogOpen}
        title="Remove from wishlist?"
        description={
          editingItem
            ? `Remove "${editingItem.title}" from your wishlist? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={() => {
          if (!editingItem) return;
          setDeleteDialogOpen(false);
          void onDelete(editingItem.id);
        }}
      />
    </div>
  );
}
