import { useEffect, useRef } from 'react';
import { BookOpen, Check, CheckCircle2, Clapperboard, Trash2, Tv } from 'lucide-react';
import { getPriorityConfig } from '../config';
import type { EntryType, WishlistItem } from '../types';
import { getPlaceholderPalette } from '../utils/color';
import { formatShortDate } from '../utils/date';
import { shouldHideItemArtwork } from '../utils/linkState';
import { extractMatchYear, isWishlistItemLinked } from '../utils/match';
import { getWishlistPosterCacheKey } from '../utils/posterCache';
import { getTypeLabel } from '../utils/summary';
import { BookCover } from './BookCover';
import { PosterImage } from './PosterImage';

export type WishlistSwipeAction = 'record' | 'delete' | null;

interface WishlistTileProps {
  item: WishlistItem;
  isDark: boolean;
  hideImage?: boolean;
  isRecorded?: boolean;
  openAction: WishlistSwipeAction;
  onOpenActionChange: (action: WishlistSwipeAction) => void;
  onSelect: (item: WishlistItem) => void;
  onRecordIt: (item: WishlistItem) => void;
  onRequestDelete: (item: WishlistItem) => void;
}

const RECORD_ACTION_WIDTH = 88;
const DELETE_ACTION_WIDTH = 82;
const OPEN_THRESHOLD = 40;

function renderTypeIcon(type: EntryType, color: string) {
  const props = {
    className: 'h-6 w-6',
    strokeWidth: 1.85,
    style: { color },
    'aria-hidden': true as const,
  };
  if (type === 'tv') return <Tv {...props} />;
  if (type === 'book') return <BookOpen {...props} />;
  return <Clapperboard {...props} />;
}

export function WishlistTile({
  item,
  isDark,
  hideImage = false,
  isRecorded = false,
  openAction,
  onOpenActionChange,
  onSelect,
  onRecordIt,
  onRequestDelete,
}: WishlistTileProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const recordBgRef = useRef<HTMLDivElement>(null);
  const deleteBgRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    startOffset: number;
    currentOffset: number;
    lockedAxis: 'x' | 'y' | null;
    didSwipe: boolean;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    startOffset: 0,
    currentOffset: 0,
    lockedAxis: null,
    didSwipe: false,
  });

  const palette = getPlaceholderPalette(item.title);
  const blockBg = isDark ? palette.darkBg : palette.lightBg;
  const iconColor = isDark ? palette.darkText : palette.lightText;
  const priority = getPriorityConfig(item.priority);
  const priorityColor = isDark ? priority.darkColor : priority.color;
  const typeLabel = getTypeLabel(item.type);
  const recordedLabel = formatShortDate(item.recordedAt);
  const displayYear = extractMatchYear(item.releaseYear);
  const isLinked = isWishlistItemLinked(item);
  const hasBookImageCandidate =
    item.type === 'book' &&
    Boolean(item.coverId || item.coverEditionKey || item.isbn || item.posterUrl);
  const hasPosterCandidate = item.type !== 'book' && Boolean(item.posterUrl);
  const effectiveHideImage = shouldHideItemArtwork(item, hideImage);
  const showLinkedMedia =
    !effectiveHideImage && isLinked && (hasBookImageCandidate || hasPosterCandidate);

  const getRestOffset = (action: WishlistSwipeAction) => {
    if (action === 'record') return RECORD_ACTION_WIDTH;
    if (action === 'delete') return -DELETE_ACTION_WIDTH;
    return 0;
  };

  const syncBackgroundVisibility = (offset: number) => {
    if (recordBgRef.current) {
      recordBgRef.current.style.visibility = offset > 0 ? 'visible' : 'hidden';
    }
    if (deleteBgRef.current) {
      deleteBgRef.current.style.visibility = offset < 0 ? 'visible' : 'hidden';
    }
  };

  useEffect(() => {
    syncBackgroundVisibility(getRestOffset(openAction));
  }, [openAction]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    const startOffset = getRestOffset(openAction);
    swipeRef.current = {
      active: true,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startOffset,
      currentOffset: startOffset,
      lockedAxis: null,
      didSwipe: false,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = swipeRef.current;
    if (!state.active || state.pointerId !== event.pointerId) return;

    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;

    if (!state.lockedAxis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        state.lockedAxis = 'x';
        state.didSwipe = true;
        try {
          cardRef.current?.setPointerCapture(event.pointerId);
        } catch {
          // Ignore if pointer capture is unavailable
        }
      } else {
        state.lockedAxis = 'y';
        state.active = false;
        return;
      }
    }

    if (state.lockedAxis === 'x') {
      const rawNext = state.startOffset + dx;
      const clamped = Math.max(
        -DELETE_ACTION_WIDTH - 16,
        Math.min(RECORD_ACTION_WIDTH + 16, rawNext)
      );
      state.currentOffset = clamped;
      syncBackgroundVisibility(clamped);
      if (cardRef.current) {
        cardRef.current.style.transition = 'none';
        cardRef.current.style.transform = `translate3d(${clamped}px, 0, 0)`;
      }
    }
  };

  const finishSwipe = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = swipeRef.current;
    if (!state.active || state.pointerId !== event.pointerId) return;
    state.active = false;
    state.pointerId = null;

    if (state.lockedAxis === 'x') {
      try {
        if (cardRef.current?.hasPointerCapture(event.pointerId)) {
          cardRef.current.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore release errors
      }
    }

    let nextAction: WishlistSwipeAction = openAction;
    if (state.lockedAxis === 'x') {
      if (state.currentOffset > OPEN_THRESHOLD) {
        nextAction = 'record';
      } else if (state.currentOffset < -OPEN_THRESHOLD) {
        nextAction = 'delete';
      } else {
        nextAction = null;
      }
    }

    if (cardRef.current) {
      cardRef.current.style.transition = 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)';
      cardRef.current.style.transform = `translate3d(${getRestOffset(nextAction)}px, 0, 0)`;
    }

    if (state.lockedAxis === 'x') {
      syncBackgroundVisibility(getRestOffset(nextAction));
      onOpenActionChange(nextAction);
    }
  };

  const handleTileClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (swipeRef.current.didSwipe) {
      swipeRef.current.didSwipe = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (openAction !== null) {
      onOpenActionChange(null);
      return;
    }
    onSelect(item);
  };

  const currentTranslateX = getRestOffset(openAction);

  return (
    <div className="relative overflow-hidden rounded-[18px] shadow-[0_2px_10px_rgba(31,29,26,0.06)] dark:shadow-[0_2px_12px_rgba(0,0,0,0.38)]">
      {/* Swipe-right revealed Record it action */}
      <div
        ref={recordBgRef}
        style={{ visibility: openAction === 'record' ? 'visible' : 'hidden' }}
        className="absolute inset-y-0 left-0 flex w-[104px] items-stretch justify-start bg-[#2F6E4E] dark:bg-[#3A845E]"
      >
        <button
          type="button"
          tabIndex={openAction === 'record' ? 0 : -1}
          aria-label={`Record ${item.title}`}
          onClick={() => {
            onOpenActionChange(null);
            onRecordIt(item);
          }}
          className="flex min-h-[48px] w-[88px] flex-col items-center justify-center gap-1 text-white transition-opacity active:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-white"
        >
          <Check className="h-[19px] w-[19px]" strokeWidth={2.35} aria-hidden="true" />
          <span className="text-[11px] font-semibold">Record it</span>
        </button>
      </div>

      {/* Swipe-left revealed Delete action */}
      <div
        ref={deleteBgRef}
        style={{ visibility: openAction === 'delete' ? 'visible' : 'hidden' }}
        className="absolute inset-y-0 right-0 flex w-[98px] items-stretch justify-end bg-[#B13D33] dark:bg-[#9E352D]"
      >
        <button
          type="button"
          tabIndex={openAction === 'delete' ? 0 : -1}
          aria-label={`Delete ${item.title}`}
          onClick={() => {
            onOpenActionChange(null);
            onRequestDelete(item);
          }}
          className="flex min-h-[48px] w-[82px] flex-col items-center justify-center gap-1 text-white transition-opacity active:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-white"
        >
          <Trash2 className="h-[18px] w-[18px]" strokeWidth={2.1} aria-hidden="true" />
          <span className="text-[11px] font-semibold">Delete</span>
        </button>
      </div>

      {/* Foreground horizontal tile */}
      <div
        ref={cardRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishSwipe}
        onPointerCancel={finishSwipe}
        style={{
          transform: `translate3d(${currentTranslateX}px, 0, 0)`,
          transition: 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
          touchAction: 'pan-y',
        }}
        className="relative z-10 select-none bg-surface dark:bg-surface-dark"
      >
        <button
          type="button"
          onClick={handleTileClick}
          className="flex min-h-[96px] w-full items-center gap-3 p-3 text-left transition-colors hover:bg-surface-muted/35 active:bg-surface-muted/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent dark:hover:bg-surface-muted-dark/35 dark:active:bg-surface-muted-dark/60 dark:focus-visible:outline-accent-dark"
        >
          {/* Poster/cover for linked titles (respecting Settings hideImage), otherwise placeholder with type icon */}
          {showLinkedMedia ? (
            <div className="h-[72px] w-[48px] shrink-0 overflow-hidden rounded-[10px]">
              {item.type === 'book' ? (
                <BookCover
                  title={item.title}
                  coverId={item.coverId}
                  coverEditionKey={item.coverEditionKey}
                  isbn={item.isbn}
                  posterUrl={item.posterUrl}
                  cacheKey={getWishlistPosterCacheKey(item.id)}
                  creator={item.creator}
                  releaseYear={item.releaseYear}
                  isDark={isDark}
                  size="xs"
                  hideImage={effectiveHideImage}
                />
              ) : (
                <PosterImage
                  title={item.title}
                  posterUrl={item.posterUrl}
                  cacheKey={getWishlistPosterCacheKey(item.id)}
                  creator={item.creator}
                  releaseYear={item.releaseYear}
                  type={item.type}
                  isDark={isDark}
                  size="xs"
                  loading="lazy"
                  hideImage={effectiveHideImage}
                />
              )}
            </div>
          ) : (
            <div
              className="flex h-[72px] w-[56px] shrink-0 items-center justify-center rounded-[12px]"
              style={{ backgroundColor: blockBg }}
            >
              {renderTypeIcon(item.type, iconColor)}
            </div>
          )}

          {/* Middle title (+ muted year) and type · priority */}
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5">
            <div className="flex min-w-0 w-full items-baseline gap-1">
              <h3 className="min-w-0 truncate text-[15px] font-semibold leading-[1.3] text-ink dark:text-ink-dark">
                {item.title}
              </h3>
              {displayYear && (
                <span className="shrink-0 text-[12px] font-medium tabular-nums text-ink-muted dark:text-ink-muted-dark">
                  ({displayYear})
                </span>
              )}
            </div>

            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] font-medium leading-[1.35] text-ink-muted dark:text-ink-muted-dark">
              <span className="shrink-0">{typeLabel}</span>
              <span aria-hidden="true" className="opacity-55">
                ·
              </span>
              <span
                className="inline-flex min-w-0 items-center gap-1.5"
                style={{ color: priorityColor }}
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: priorityColor }}
                />
                <span className="truncate">{priority.label}</span>
              </span>
              {isRecorded && (
                <>
                  <span aria-hidden="true" className="opacity-55">
                    ·
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-ink-muted dark:text-ink-muted-dark">
                    <CheckCircle2
                      className="h-3.5 w-3.5 shrink-0"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <span>Recorded</span>
                  </span>
                </>
              )}
            </p>
          </div>

          {/* Far-right short recorded date (never shrinks or wraps) */}
          <span className="shrink-0 self-start pt-0.5 whitespace-nowrap text-[12px] font-medium tabular-nums text-ink-muted dark:text-ink-muted-dark">
            {recordedLabel}
          </span>
        </button>
      </div>
    </div>
  );
}
