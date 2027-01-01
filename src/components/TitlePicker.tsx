import { useEffect, useRef, useState } from 'react';
import { Loader2, WifiOff, X } from 'lucide-react';
import {
  fetchSuggestions,
  getProviderLabel,
  OMDB_MISSING_KEY_MESSAGE,
} from '../api/suggestions';
import { CONFIG } from '../config';
import type { EntrySource, EntryType, Suggestion } from '../types';
import { BookCover } from './BookCover';
import { PosterImage } from './PosterImage';

export interface TitlePickerBookMeta {
  coverId?: number;
  coverEditionKey?: string;
  isbn?: string;
}

interface TitlePickerProps {
  inputId: string;
  label: string;
  type: EntryType;
  title: string;
  source: EntrySource;
  externalId: string;
  posterUrl?: string;
  releaseYear?: string;
  creator?: string;
  bookMeta?: TitlePickerBookMeta;
  placeholder: string;
  error?: string;
  isDark: boolean;
  isOnline: boolean;
  autoFocus?: boolean;
  /** Increment or change to skip one automatic search cycle (e.g. initial load of an existing/linked item) */
  skipInitialSearch?: boolean;
  /** If true, first non-skipped search runs without debounce */
  immediateInitialSearch?: boolean;
  /** Optional external ref that signals the next search cycle should run immediately (no debounce) */
  immediateSearchRef?: React.MutableRefObject<boolean>;
  /** Optional external ref that signals the next search cycle should be skipped */
  skipNextSearchRef?: React.MutableRefObject<boolean>;
  /** Optional subtle note shown inside the matched preview chip (e.g. loading details) */
  loadingMatchDetails?: boolean;
  /** Suppress the inline OMDb key/limit banner when the parent page already shows one */
  hideOmdbStatusBanner?: boolean;
  onTitleChange: (value: string) => void;
  onSelectSuggestion: (item: Suggestion) => void;
  onClearMatch: () => void;
}

export function TitlePicker({
  inputId,
  label,
  type,
  title,
  source,
  externalId,
  posterUrl,
  releaseYear,
  creator,
  bookMeta,
  placeholder,
  error,
  isDark,
  isOnline,
  autoFocus = false,
  skipInitialSearch = false,
  immediateInitialSearch = false,
  immediateSearchRef: externalImmediateRef,
  skipNextSearchRef: externalSkipRef,
  loadingMatchDetails = false,
  hideOmdbStatusBanner = false,
  onTitleChange,
  onSelectSuggestion,
  onClearMatch,
}: TitlePickerProps) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const internalSkipRef = useRef<boolean>(skipInitialSearch);
  const internalImmediateRef = useRef<boolean>(immediateInitialSearch);
  const skipRef = externalSkipRef ?? internalSkipRef;
  const immediateRef = externalImmediateRef ?? internalImmediateRef;
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const omdbKeyMissingForType = type !== 'book' && !CONFIG.OMDB_API_KEY;

  useEffect(() => {
    if (!autoFocus) return;
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(id);
  }, [autoFocus]);

  // Close suggestions dropdown on outside tap
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  // Reset transient dropdown state whenever type changes
  const prevTypeRef = useRef<EntryType>(type);
  useEffect(() => {
    if (prevTypeRef.current !== type) {
      prevTypeRef.current = type;
      setSuggestions([]);
      setSearchError(null);
      setHasSearched(false);
    }
  }, [type]);

  // Debounced live suggestion search (OMDb for movies/TV after 3 chars, Open Library for books)
  useEffect(() => {
    if (skipRef.current) {
      skipRef.current = false;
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

    const runSearch = () => {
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
    };

    const runImmediately = immediateRef.current;
    if (runImmediately) {
      immediateRef.current = false;
      runSearch();
      return () => {
        controller.abort();
      };
    }

    const timer = window.setTimeout(runSearch, CONFIG.SUGGESTION_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [title, type, omdbKeyMissingForType, skipRef, immediateRef]);

  const handleSelect = (item: Suggestion) => {
    skipRef.current = true;
    setDropdownOpen(false);
    setSuggestions([]);
    setHasSearched(false);
    setSearchError(null);
    onSelectSuggestion(item);
  };

  return (
    <div ref={containerRef} className="relative flex flex-col gap-2">
      <label
        htmlFor={inputId}
        className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark"
      >
        {label}
      </label>

      <input
        ref={inputRef}
        id={inputId}
        type="text"
        autoComplete="off"
        autoCorrect="off"
        value={title}
        onChange={(e) => onTitleChange(e.target.value)}
        onFocus={() => {
          if (
            title.trim() &&
            !omdbKeyMissingForType &&
            (suggestions.length > 0 || searchError || hasSearched)
          ) {
            setDropdownOpen(true);
          }
        }}
        placeholder={placeholder}
        className={`min-h-[50px] w-full rounded-2xl border bg-surface px-4 text-[15px] text-ink placeholder:text-ink-muted/65 transition-colors focus:border-accent focus:outline-none dark:bg-surface-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark/55 dark:focus:border-accent-dark ${
          error
            ? 'border-[#B13D33] dark:border-[#E68A82]'
            : 'border-hairline dark:border-hairline-dark'
        }`}
      />

      {!hideOmdbStatusBanner && omdbKeyMissingForType && (
        <p className="rounded-xl bg-[#F6ECE9] px-3 py-2 text-[12px] font-medium leading-[1.45] text-[#8E3830] dark:bg-[#332321] dark:text-[#EDABA5]">
          {OMDB_MISSING_KEY_MESSAGE}
        </p>
      )}

      {error && (
        <p className="text-[12px] font-medium text-[#A63D34] dark:text-[#E68A82]">{error}</p>
      )}

      {/* Matched item preview chip */}
      {source !== 'manual' && (
        <div className="flex items-center gap-3 rounded-2xl bg-surface p-2.5 shadow-[0_1px_4px_rgba(31,29,26,0.05)] dark:bg-surface-dark">
          <div className="w-10 shrink-0 overflow-hidden rounded-lg">
            {type === 'book' ? (
              <BookCover
                title={title}
                coverId={bookMeta?.coverId}
                coverEditionKey={bookMeta?.coverEditionKey}
                isbn={bookMeta?.isbn}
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
            <p className="flex items-center gap-1.5 truncate text-[12px] text-ink-muted dark:text-ink-muted-dark">
              <span className="truncate">
                {[releaseYear, creator, getProviderLabel(source)].filter(Boolean).join(' · ')}
              </span>
              {loadingMatchDetails && (
                <Loader2
                  className="h-3 w-3 shrink-0 animate-spin text-accent dark:text-accent-dark"
                  aria-label="Loading details"
                />
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClearMatch}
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
              {!isOnline && <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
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
                onClick={() => handleSelect(item)}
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
  );
}
