import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type RefObject,
} from 'react';
import { Search, X } from 'lucide-react';

export const PULL_SEARCH_BAR_HEIGHT = 56;

export function useDebouncedValue<T>(value: T, delayMs = 150): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    if (delayMs <= 0) {
      setDebounced(value);
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [value, delayMs]);

  return debounced;
}

interface UsePullDownSearchOptions {
  query: string;
  onQueryChange: (next: string) => void;
  resetToken?: string | number;
}

export interface PullDownSearchController {
  scrollRef: RefObject<HTMLDivElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
  barRef: RefObject<HTMLDivElement | null>;
  isRevealed: boolean;
  onScroll: () => void;
  onFocus: () => void;
  onBlur: (event: FocusEvent<HTMLDivElement>) => void;
  handleClear: () => void;
  handleCancel: () => void;
  clearAndHide: () => void;
  revealAndFocus: () => void;
}

export function usePullDownSearch({
  query,
  onQueryChange,
  resetToken,
}: UsePullDownSearchOptions): PullDownSearchController {
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const snapTimerRef = useRef<number | null>(null);
  const blurTimerRef = useRef<number | null>(null);
  const isProgrammaticSnapRef = useRef(false);
  const queryRef = useRef(query);
  queryRef.current = query;

  const [isRevealed, setIsRevealed] = useState(query.trim().length > 0);

  const clearTimers = useCallback(() => {
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
    if (blurTimerRef.current !== null) {
      window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
  }, []);

  const snapTo = useCallback((targetTop: number, smooth: boolean) => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    if (Math.abs(scroller.scrollTop - targetTop) < 1) {
      setIsRevealed(targetTop === 0);
      return;
    }
    isProgrammaticSnapRef.current = true;
    setIsRevealed(targetTop === 0);
    scroller.scrollTo({
      top: targetTop,
      behavior: smooth ? 'smooth' : 'auto',
    });
    window.setTimeout(() => {
      isProgrammaticSnapRef.current = false;
    }, smooth ? 320 : 40);
  }, []);

  // Position search bar on mount and whenever resetToken (e.g. tab switch) changes:
  // hidden if empty, visible if query is non-empty.
  useLayoutEffect(() => {
    clearTimers();
    const scroller = scrollRef.current;
    if (!scroller) return;
    const hasQuery = queryRef.current.trim().length > 0;
    const targetTop = hasQuery ? 0 : PULL_SEARCH_BAR_HEIGHT;
    scroller.scrollTop = targetTop;
    setIsRevealed(hasQuery);
  }, [resetToken, clearTimers]);

  // Listen for native scrollend when supported to settle immediately
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return undefined;

    const settle = () => {
      if (isProgrammaticSnapRef.current) return;
      const top = scroller.scrollTop;
      if (top > 0 && top < PULL_SEARCH_BAR_HEIGHT) {
        if (queryRef.current.trim().length > 0) {
          snapTo(0, true);
        } else if (top < PULL_SEARCH_BAR_HEIGHT * 0.52) {
          snapTo(0, true);
        } else {
          snapTo(PULL_SEARCH_BAR_HEIGHT, true);
        }
      } else if (top === 0) {
        setIsRevealed(true);
      } else {
        setIsRevealed(false);
      }
    };

    scroller.addEventListener('scrollend', settle);
    return () => {
      scroller.removeEventListener('scrollend', settle);
    };
  }, [snapTo]);

  useEffect(() => clearTimers, [clearTimers]);

  const onScroll = useCallback(() => {
    const scroller = scrollRef.current;
    if (!scroller || isProgrammaticSnapRef.current) return;

    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
    }

    const currentTop = scroller.scrollTop;
    if (currentTop <= 2) {
      setIsRevealed(true);
    } else if (currentTop >= PULL_SEARCH_BAR_HEIGHT - 2) {
      setIsRevealed(false);
    }

    // Fallback settle timer for browsers without scrollend (e.g. Safari/older WebView)
    snapTimerRef.current = window.setTimeout(() => {
      snapTimerRef.current = null;
      const top = scroller.scrollTop;
      if (top > 0 && top < PULL_SEARCH_BAR_HEIGHT) {
        if (queryRef.current.trim().length > 0) {
          snapTo(0, true);
        } else if (top < PULL_SEARCH_BAR_HEIGHT * 0.52) {
          snapTo(0, true);
        } else {
          snapTo(PULL_SEARCH_BAR_HEIGHT, true);
        }
      }
    }, 140);
  }, [snapTo]);

  const onFocus = useCallback(() => {
    if (blurTimerRef.current !== null) {
      window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    snapTo(0, true);
  }, [snapTo]);

  const onBlur = useCallback(
    (event: FocusEvent<HTMLDivElement>) => {
      const nextTarget = event.relatedTarget as Node | null;
      if (nextTarget && barRef.current?.contains(nextTarget)) {
        return;
      }
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
      }
      blurTimerRef.current = window.setTimeout(() => {
        blurTimerRef.current = null;
        if (barRef.current?.contains(document.activeElement)) return;
        if (queryRef.current.trim().length === 0) {
          snapTo(PULL_SEARCH_BAR_HEIGHT, true);
        }
      }, 90);
    },
    [snapTo]
  );

  const handleClear = useCallback(() => {
    onQueryChange('');
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, [onQueryChange]);

  const clearAndHide = useCallback(() => {
    clearTimers();
    onQueryChange('');
    inputRef.current?.blur();
    snapTo(PULL_SEARCH_BAR_HEIGHT, true);
  }, [clearTimers, onQueryChange, snapTo]);

  const handleCancel = useCallback(() => {
    clearAndHide();
  }, [clearAndHide]);

  const revealAndFocus = useCallback(() => {
    snapTo(0, true);
    window.setTimeout(() => {
      inputRef.current?.focus();
    }, 80);
  }, [snapTo]);

  return {
    scrollRef,
    inputRef,
    barRef,
    isRevealed,
    onScroll,
    onFocus,
    onBlur,
    handleClear,
    handleCancel,
    clearAndHide,
    revealAndFocus,
  };
}

interface PullDownSearchBarProps {
  query: string;
  onQueryChange: (next: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  controller: PullDownSearchController;
  className?: string;
}

export function PullDownSearchBar({
  query,
  onQueryChange,
  placeholder = 'Search titles…',
  ariaLabel = 'Search titles',
  controller,
  className = '',
}: PullDownSearchBarProps) {
  return (
    <div
      ref={controller.barRef}
      onBlur={controller.onBlur}
      className={`flex h-[56px] shrink-0 snap-start items-center gap-2 pt-[calc(env(safe-area-inset-top,0px)*0)] ${className}`}
      style={{ height: `${PULL_SEARCH_BAR_HEIGHT}px` }}
    >
      <div
        className="flex h-[40px] min-w-0 flex-1 items-center gap-2 rounded-full bg-surface-muted px-3.5 transition-colors focus-within:ring-2 focus-within:ring-accent/35 dark:bg-surface-muted-dark dark:focus-within:ring-accent-dark/40"
        onClick={() => controller.inputRef.current?.focus()}
      >
        <Search
          className="h-4 w-4 shrink-0 text-ink-muted dark:text-ink-muted-dark"
          aria-hidden="true"
        />
        <input
          ref={controller.inputRef}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={query}
          aria-label={ariaLabel}
          placeholder={placeholder}
          onFocus={controller.onFocus}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              controller.handleCancel();
            }
          }}
          className="min-w-0 flex-1 bg-transparent text-[14px] text-ink placeholder:text-ink-muted/75 focus:outline-none dark:text-ink-dark dark:placeholder:text-ink-muted-dark/70 [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
        />
        {query.length > 0 && (
          <button
            type="button"
            aria-label="Clear search"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              controller.handleClear();
            }}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#DDD7CC] text-ink-muted transition-colors hover:text-ink active:scale-95 dark:bg-[#3A352E] dark:text-ink-muted-dark dark:hover:text-ink-dark"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden="true" />
          </button>
        )}
      </div>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={controller.handleCancel}
        className="flex min-h-[40px] shrink-0 items-center px-1.5 text-[14px] font-medium text-accent transition-colors hover:text-accent-hover active:opacity-75 dark:text-accent-dark"
      >
        Cancel
      </button>
    </div>
  );
}

interface EmptySearchStateProps {
  query: string;
  hint?: string;
}

export function EmptySearchState({ query, hint }: EmptySearchStateProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-14 text-center">
      <svg
        viewBox="0 0 88 88"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-20 w-20 text-ink-muted/70 dark:text-ink-muted-dark/65"
        aria-hidden="true"
      >
        <circle
          cx="39"
          cy="39"
          r="21"
          fill="currentColor"
          fillOpacity="0.08"
          stroke="currentColor"
          strokeWidth="2.6"
        />
        <path
          d="M31 31.5C33.4 29 36.2 27.9 39.2 27.9"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeOpacity="0.55"
        />
        <line
          x1="54.2"
          y1="54.2"
          x2="70"
          y2="70"
          stroke="currentColor"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <circle cx="39" cy="39" r="3" fill="currentColor" fillOpacity="0.32" />
      </svg>
      <p className="mt-4 max-w-[270px] text-[15px] font-medium leading-[1.45] text-ink dark:text-ink-dark">
        No titles match “{query.trim()}”
      </p>
      {hint && (
        <p className="mt-1.5 max-w-[260px] text-[13px] leading-[1.45] text-ink-muted dark:text-ink-muted-dark">
          {hint}
        </p>
      )}
    </div>
  );
}
