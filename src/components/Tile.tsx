import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { CONFIG } from '../config';
import type { Entry } from '../types';
import {
  buildPosterShadow,
  extractDominantColor,
  getPlaceholderPalette,
} from '../utils/color';
import { formatRuntime, normalizePosterUrl } from '../utils/format';
import { triggerLightHaptic } from '../utils/haptics';
import { shouldHideItemArtwork } from '../utils/linkState';
import { getRewatchableLabel } from '../utils/summary';
import { BookCover } from './BookCover';
import { PosterImage } from './PosterImage';
import { StarRatingDisplay } from './StarRating';

const LONG_PRESS_MOVE_TOLERANCE_PX = 10;

interface TileProps {
  entry: Entry;
  isDark: boolean;
  onSelect: (entry: Entry) => void;
  onLongPress?: (entry: Entry) => void;
  menuOpen?: boolean;
  showYear?: boolean;
  hideImage?: boolean;
  typeLabel?: string;
}

function getTileYear(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toUpperCase() === 'N/A') return null;
  const match = /(\d{4})/.exec(trimmed);
  return match ? match[1] : null;
}

function getTileMetaBadge(entry: Entry): string | null {
  if (entry.type === 'tv') {
    const watchedCount = entry.watchedSeasons?.length ?? 0;
    const totalCount = entry.totalSeasons ?? 0;
    if (watchedCount > 0 && totalCount > 0) {
      return `${watchedCount}/${totalCount} seasons`;
    }
    if (watchedCount > 0) {
      return `${watchedCount} ${watchedCount === 1 ? 'season' : 'seasons'}`;
    }
    if (totalCount > 0) {
      return `${totalCount} ${totalCount === 1 ? 'season' : 'seasons'}`;
    }
    return null;
  }

  if (entry.type === 'movie') {
    return formatRuntime(entry.runtimeMinutes) ?? null;
  }

  if (entry.type === 'book') {
    if (entry.pageCount && entry.pageCount > 0 && Number.isFinite(entry.pageCount)) {
      const pages = Math.round(entry.pageCount);
      return `${pages} ${pages === 1 ? 'page' : 'pages'}`;
    }
    return null;
  }

  return null;
}

function isPullSearchAnimating(node: Element | null): boolean {
  const main = node?.closest('main');
  return Boolean(main?.querySelector('[data-search-animating="true"]'));
}

export function Tile({
  entry,
  isDark,
  onSelect,
  onLongPress,
  menuOpen = false,
  showYear = false,
  hideImage = false,
  typeLabel,
}: TileProps) {
  const redoLabel = getRewatchableLabel(entry.type, false);
  const metaBadge = getTileMetaBadge(entry);
  const displayYear = showYear ? getTileYear(entry.releaseYear) : null;
  const effectiveHideImage = hideImage || shouldHideItemArtwork(entry);
  const normalizedUrl =
    !effectiveHideImage && entry.type !== 'book' ? normalizePosterUrl(entry.posterUrl) : undefined;
  const [posterColor, setPosterColor] = useState<string | null>(null);
  const [holding, setHolding] = useState(false);

  const buttonRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<number | null>(null);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const longPressFiredRef = useRef(false);
  const suppressContextUntilRef = useRef(0);
  const scrollCleanupRef = useRef<(() => void) | null>(null);
  const onLongPressRef = useRef(onLongPress);
  onLongPressRef.current = onLongPress;
  const entryRef = useRef(entry);
  entryRef.current = entry;

  useEffect(() => {
    let active = true;
    setPosterColor(null);
    if (!normalizedUrl) return undefined;

    void extractDominantColor(normalizedUrl).then((color) => {
      if (active && color) {
        setPosterColor(color);
      }
    });

    return () => {
      active = false;
    };
  }, [normalizedUrl]);

  const cancelPendingPress = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (scrollCleanupRef.current) {
      scrollCleanupRef.current();
      scrollCleanupRef.current = null;
    }
    startPointRef.current = null;
    setHolding(false);
  }, []);

  useEffect(() => {
    return () => {
      cancelPendingPress();
    };
  }, [cancelPendingPress]);

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    longPressFiredRef.current = false;
    if (!onLongPressRef.current) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (isPullSearchAnimating(buttonRef.current)) return;

    cancelPendingPress();
    startPointRef.current = { x: event.clientX, y: event.clientY };
    setHolding(true);

    const onScrollCancel = () => {
      cancelPendingPress();
    };
    window.addEventListener('scroll', onScrollCancel, { capture: true, passive: true });
    scrollCleanupRef.current = () => {
      window.removeEventListener('scroll', onScrollCancel, { capture: true });
    };

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (scrollCleanupRef.current) {
        scrollCleanupRef.current();
        scrollCleanupRef.current = null;
      }
      startPointRef.current = null;
      setHolding(false);

      if (!onLongPressRef.current || isPullSearchAnimating(buttonRef.current)) return;

      longPressFiredRef.current = true;
      suppressContextUntilRef.current = performance.now() + 700;
      triggerLightHaptic();
      onLongPressRef.current(entryRef.current);
    }, CONFIG.LONG_PRESS_MS);
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const start = startPointRef.current;
    if (!start) return;
    const distance = Math.hypot(event.clientX - start.x, event.clientY - start.y);
    if (distance > LONG_PRESS_MOVE_TOLERANCE_PX) {
      cancelPendingPress();
    }
  };

  const handlePointerEnd = () => {
    cancelPendingPress();
  };

  const handleContextMenu = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (!onLongPressRef.current) return;
    if (performance.now() < suppressContextUntilRef.current) return;
    if (isPullSearchAnimating(buttonRef.current)) return;

    cancelPendingPress();
    longPressFiredRef.current = true;
    triggerLightHaptic();
    onLongPressRef.current(entryRef.current);
  };

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onSelect(entry);
  };

  const palette = getPlaceholderPalette(entry.title);
  const shadowColor = posterColor ?? (isDark ? palette.darkBg : palette.lightBg);
  const cardShadow = buildPosterShadow(shadowColor, isDark);

  const motionStateClass = menuOpen
    ? 'relative z-20 -translate-y-0.5 scale-[1.01] ring-2 ring-accent ring-offset-2 ring-offset-canvas dark:ring-accent-dark dark:ring-offset-canvas-dark'
    : holding
      ? 'scale-[0.97]'
      : 'active:scale-[0.97]';

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={handleClick}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onTouchCancel={handlePointerEnd}
      onContextMenu={handleContextMenu}
      style={{
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
      }}
      className={`group flex min-w-0 w-full select-none flex-col gap-2 rounded-2xl text-left transition-[transform,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent dark:focus-visible:outline-accent-dark ${motionStateClass}`}
    >
      <div
        className="relative w-full overflow-hidden rounded-[18px] transition-shadow duration-300"
        style={{ boxShadow: cardShadow }}
      >
        {entry.type === 'book' ? (
          <BookCover
            title={entry.title}
            coverId={entry.coverId}
            coverEditionKey={entry.coverEditionKey}
            isbn={entry.isbn}
            posterUrl={entry.posterUrl}
            creator={entry.creator}
            releaseYear={entry.releaseYear}
            isDark={isDark}
            size="md"
            hideImage={effectiveHideImage}
          />
        ) : (
          <PosterImage
            title={entry.title}
            posterUrl={entry.posterUrl}
            creator={entry.creator}
            releaseYear={entry.releaseYear}
            type={entry.type}
            isDark={isDark}
            size="md"
            loading="lazy"
            hideImage={effectiveHideImage}
          />
        )}

        {entry.rewatchable && (
          <span
            title={redoLabel}
            aria-label={redoLabel}
            className="absolute top-2 right-2 flex h-8 w-8 items-center justify-center rounded-full bg-surface/90 text-accent shadow-[0_1px_4px_rgba(0,0,0,0.16)] backdrop-blur-sm dark:bg-[#1E1C19]/88 dark:text-accent-dark"
          >
            <RotateCcw className="h-4 w-4" strokeWidth={2.1} aria-hidden="true" />
          </span>
        )}
      </div>

      <div className="flex min-w-0 w-full flex-col gap-1 px-0.5">
        {showYear ? (
          <div className="flex min-w-0 w-full items-baseline gap-1">
            <h3 className="min-w-0 truncate text-[14px] font-semibold leading-[1.3] text-ink dark:text-ink-dark">
              {entry.title}
            </h3>
            {displayYear && (
              <span className="shrink-0 text-[12px] font-medium tabular-nums text-ink-muted dark:text-ink-muted-dark">
                ({displayYear})
              </span>
            )}
          </div>
        ) : (
          <h3 className="line-clamp-2 text-[14px] font-semibold leading-[1.3] text-ink dark:text-ink-dark">
            {entry.title}
          </h3>
        )}
        <StarRatingDisplay rating={entry.rating} size="sm" />
        {typeLabel || metaBadge ? (
          <div className="flex min-h-[15px] min-w-0 items-center gap-1.5 text-[11px] font-medium leading-[15px] text-ink-muted dark:text-ink-muted-dark">
            {typeLabel && (
              <span className="shrink-0 font-semibold text-accent dark:text-accent-dark">
                {typeLabel}
              </span>
            )}
            {typeLabel && metaBadge && (
              <span aria-hidden="true" className="shrink-0 opacity-50">
                ·
              </span>
            )}
            {metaBadge && <span className="min-w-0 truncate tabular-nums">{metaBadge}</span>}
          </div>
        ) : (
          <span aria-hidden="true" className="h-[15px] shrink-0" />
        )}
      </div>
    </button>
  );
}
