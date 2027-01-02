import { useEffect, useRef } from 'react';
import { Pencil, RotateCcw, Trash2 } from 'lucide-react';
import type { Entry } from '../types';
import { getEntryYear } from '../utils/date';
import { shouldHideItemArtwork } from '../utils/linkState';
import { getTypeLabel } from '../utils/summary';
import { BookCover } from './BookCover';
import { PosterImage } from './PosterImage';

interface TileActionMenuProps {
  entry: Entry | null;
  isDark: boolean;
  hideImage: boolean;
  onClose: () => void;
  onToggleRewatchable: (entry: Entry) => void;
  onEdit: (entry: Entry) => void;
  onDelete: (entry: Entry) => void;
}

function getDisplayYear(entry: Entry): string {
  const raw = entry.releaseYear?.trim();
  if (raw && raw.toUpperCase() !== 'N/A') {
    const match = /(\d{4})/.exec(raw);
    if (match) return match[1];
  }
  return String(getEntryYear(entry.consumedAt));
}

export function TileActionMenu({
  entry,
  isDark,
  hideImage,
  onClose,
  onToggleRewatchable,
  onEdit,
  onDelete,
}: TileActionMenuProps) {
  const firstActionRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!entry) return undefined;

    const focusTimer = window.setTimeout(() => {
      firstActionRef.current?.focus();
    }, 10);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const items = Array.from(
          menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []
        );
        if (items.length === 0) return;
        event.preventDefault();
        const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        const nextIndex =
          currentIndex === -1
            ? delta === 1
              ? 0
              : items.length - 1
            : (currentIndex + delta + items.length) % items.length;
        items[nextIndex]?.focus();
      }
    };

    const onScroll = () => {
      onClose();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [entry, onClose]);

  if (!entry) return null;

  const isBook = entry.type === 'book';
  const rewatchableLabel = entry.rewatchable
    ? isBook
      ? 'Remove re-readable'
      : 'Remove rewatchable'
    : isBook
      ? 'Mark as re-readable'
      : 'Mark as rewatchable';

  const typeYearLine = `${getTypeLabel(entry.type, false)} · ${getDisplayYear(entry)}`;
  const effectiveHideImage = hideImage || shouldHideItemArtwork(entry);

  return (
    <div
      data-no-tab-swipe="true"
      className="absolute inset-x-0 top-0 z-40"
      style={{
        bottom: 'calc(var(--bottom-bar-height) + env(safe-area-inset-bottom, 0px))',
        touchAction: 'none',
      }}
      onWheel={(event) => event.preventDefault()}
      onTouchMove={(event) => event.preventDefault()}
    >
      {/* 40% dark backdrop covering everything above the bottom bar (bottom bar stays visible) */}
      <button
        type="button"
        aria-label="Close action menu"
        onClick={onClose}
        className="animate-fade-in absolute inset-0 cursor-default bg-black/40"
      />

      {/* Compact action card sitting 8 px above the bottom bar */}
      <div
        ref={menuRef}
        role="menu"
        aria-label={`Actions for ${entry.title}`}
        className="animate-tile-menu-up absolute right-4 bottom-2 left-4 z-10 overflow-hidden rounded-[20px] bg-surface text-ink shadow-[0_12px_36px_rgba(0,0,0,0.22)] dark:bg-surface-dark dark:text-ink-dark dark:shadow-[0_14px_40px_rgba(0,0,0,0.6)]"
      >
        {/* Header row: thumbnail, 1-line truncated title, muted type & year */}
        <div className="flex items-center gap-3 border-b border-hairline px-4 py-3 dark:border-hairline-dark">
          <div className="w-10 shrink-0 overflow-hidden rounded-[8px] shadow-[0_1px_4px_rgba(0,0,0,0.16)]">
            {isBook ? (
              <BookCover
                title={entry.title}
                coverId={entry.coverId}
                coverEditionKey={entry.coverEditionKey}
                isbn={entry.isbn}
                posterUrl={entry.posterUrl}
                creator={entry.creator}
                releaseYear={entry.releaseYear}
                isDark={isDark}
                size="xs"
                hidePlaceholderText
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
                size="xs"
                loading="eager"
                hidePlaceholderText
                hideImage={effectiveHideImage}
              />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold leading-tight text-ink dark:text-ink-dark">
              {entry.title}
            </p>
            <p className="mt-0.5 truncate text-[12px] font-medium tabular-nums text-ink-muted dark:text-ink-muted-dark">
              {typeYearLine}
            </p>
          </div>
        </div>

        {/* Action rows */}
        <div className="flex flex-col py-1">
          <button
            ref={firstActionRef}
            type="button"
            role="menuitem"
            onClick={() => onToggleRewatchable(entry)}
            className="row-interactive flex min-h-[52px] w-full items-center gap-3.5 px-4 py-3 text-left text-[15px] font-medium text-ink dark:text-ink-dark"
          >
            <RotateCcw
              className="h-5 w-5 shrink-0 text-accent dark:text-accent-dark"
              strokeWidth={2}
              aria-hidden="true"
            />
            <span className="min-w-0 truncate">{rewatchableLabel}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => onEdit(entry)}
            className="row-interactive flex min-h-[52px] w-full items-center gap-3.5 px-4 py-3 text-left text-[15px] font-medium text-ink dark:text-ink-dark"
          >
            <Pencil
              className="h-5 w-5 shrink-0 text-ink-muted dark:text-ink-muted-dark"
              strokeWidth={2}
              aria-hidden="true"
            />
            <span className="min-w-0 truncate">Edit</span>
          </button>

          <div className="my-1 border-t border-hairline dark:border-hairline-dark" />

          <button
            type="button"
            role="menuitem"
            onClick={() => onDelete(entry)}
            className="row-interactive-danger flex min-h-[52px] w-full items-center gap-3.5 px-4 py-3 text-left text-[15px] font-medium text-[#A63D34] dark:text-[#E68A82]"
          >
            <Trash2
              className="h-5 w-5 shrink-0 text-[#A63D34] dark:text-[#E68A82]"
              strokeWidth={2}
              aria-hidden="true"
            />
            <span className="min-w-0 truncate">Delete</span>
          </button>
        </div>
      </div>
    </div>
  );
}
