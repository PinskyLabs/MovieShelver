import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, WifiOff, X } from 'lucide-react';
import { fetchSuggestions } from '../api/suggestions';
import { CONFIG } from '../config';
import type { Entry, EntrySource, EntryType, Suggestion } from '../types';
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
  /** Allows parent to trigger the exact same unsaved-changes guard on hardware back */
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
  const [consumedAt, setConsumedAt] = useState<string>(editingEntry?.consumedAt ?? todayISO);
  const [remarks, setRemarks] = useState<string>(editingEntry?.remarks ?? '');

  // Suggestion search state
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const skipNextSearchRef = useRef<boolean>(Boolean(editingEntry));

  // Validation & dialog state
  const [validationErrors, setValidationErrors] = useState<{
    title?: string;
    rating?: string;
    consumedAt?: string;
  }>({});
  const [saving, setSaving] = useState(false);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
  const searchAreaRef = useRef<HTMLDivElement>(null);

  // Track baseline for unsaved changes detection
  const initialSnapshot = useMemo(
    () => ({
      type: editingEntry?.type ?? initialType,
      title: editingEntry?.title ?? '',
      rating: editingEntry?.rating ?? 0,
      rewatchable: editingEntry?.rewatchable ?? false,
      consumedAt: editingEntry?.consumedAt ?? todayISO,
      remarks: editingEntry?.remarks ?? '',
      posterUrl: editingEntry?.posterUrl ?? '',
    }),
    [editingEntry, initialType, todayISO]
  );

  const hasUnsavedChanges =
    type !== initialSnapshot.type ||
    title.trim() !== initialSnapshot.title.trim() ||
    rating !== initialSnapshot.rating ||
    rewatchable !== initialSnapshot.rewatchable ||
    consumedAt !== initialSnapshot.consumedAt ||
    remarks !== initialSnapshot.remarks ||
    (posterUrl ?? '') !== initialSnapshot.posterUrl;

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

  // Debounced live suggestion search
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
    // Clear matched external metadata when switching type so suggestions match
    setPosterUrl(undefined);
    setExternalId('');
    setSource('manual');
    setReleaseYear(undefined);
    setCreator(undefined);
    setSuggestions([]);
    setSearchError(null);
    setHasSearched(false);
  };

  const handleTitleChange = (nextValue: string) => {
    setTitle(nextValue);
    setValidationErrors((prev) => ({ ...prev, title: undefined }));
    // If user edits the title after selecting a suggestion, treat as manual until they pick again
    if (source !== 'manual') {
      setSource('manual');
      setExternalId('');
      setPosterUrl(undefined);
      setReleaseYear(undefined);
      setCreator(undefined);
    }
  };

  const handleSelectSuggestion = (item: Suggestion) => {
    skipNextSearchRef.current = true;
    setTitle(item.title);
    setPosterUrl(item.posterUrl);
    setExternalId(item.externalId);
    setSource(item.source);
    setReleaseYear(item.releaseYear);
    setCreator(item.creator);
    setDropdownOpen(false);
    setSuggestions([]);
    setHasSearched(false);
    setSearchError(null);
    setValidationErrors((prev) => ({ ...prev, title: undefined }));
  };

  const handleClearMatch = () => {
    setPosterUrl(undefined);
    setExternalId('');
    setSource('manual');
    setReleaseYear(undefined);
    setCreator(undefined);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const errors: { title?: string; rating?: string; consumedAt?: string } = {};

    if (!title.trim()) {
      errors.title = 'Please enter a title.';
    }
    if (rating < 1 || rating > 5) {
      errors.rating = 'Please select a star rating.';
    }
    if (!consumedAt) {
      errors.consumedAt = 'Please pick a date.';
    }

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    setSaving(true);
    const now = new Date().toISOString();
    const entry: Entry = {
      id: editingEntry?.id ?? generateId(),
      type,
      title: title.trim(),
      posterUrl,
      externalId,
      source,
      releaseYear,
      creator,
      rating,
      rewatchable,
      remarks: remarks.trim(),
      consumedAt,
      createdAt: editingEntry?.createdAt ?? now,
      updatedAt: now,
    };

    try {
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
                      {[releaseYear, creator, source === 'tmdb' ? 'TMDB' : 'Open Library']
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
              {dropdownOpen && (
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
