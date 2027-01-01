import { useEffect } from 'react';
import type { Entry } from '../types';
import { formatLongDate } from '../utils/date';
import { extractMatchYear } from '../utils/match';

interface AlreadyOnShelfDialogProps {
  open: boolean;
  existingEntry: Entry | null;
  onUpdate: () => void;
  onRemoveFromWishlist?: () => void;
  onCancel: () => void;
  zIndexClass?: string;
}

export function AlreadyOnShelfDialog({
  open,
  existingEntry,
  onUpdate,
  onRemoveFromWishlist,
  onCancel,
  zIndexClass = 'z-[70]',
}: AlreadyOnShelfDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  if (!open || !existingEntry) return null;

  const year = extractMatchYear(existingEntry.releaseYear);
  const yearPart = year ? ` (${year})` : '';
  const verb = existingEntry.type === 'book' ? 'read on' : 'watched on';
  const starWord = existingEntry.rating === 1 ? 'star' : 'stars';

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center p-4`}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="already-on-shelf-title"
      aria-describedby="already-on-shelf-desc"
    >
      <button
        type="button"
        aria-label="Cancel"
        onClick={onCancel}
        className="animate-fade-in absolute inset-0 cursor-default bg-black/50 backdrop-blur-[2px]"
      />
      <div className="animate-fade-in relative z-10 w-full max-w-[360px] rounded-[24px] bg-surface p-6 text-ink shadow-[0_16px_48px_rgba(0,0,0,0.24)] dark:bg-surface-dark dark:text-ink-dark dark:shadow-[0_18px_50px_rgba(0,0,0,0.65)]">
        <h3
          id="already-on-shelf-title"
          className="font-display text-[21px] font-semibold leading-tight"
        >
          Already on your shelf
        </h3>
        <p
          id="already-on-shelf-desc"
          className="mt-2.5 text-[14px] leading-[1.55] text-ink-muted break-words dark:text-ink-muted-dark"
        >
          You already recorded {existingEntry.title}
          {yearPart}, {verb} {formatLongDate(existingEntry.consumedAt)}, rated{' '}
          {existingEntry.rating} {starWord}.
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onUpdate}
            className="min-h-[48px] w-full rounded-2xl bg-accent px-4 text-[15px] font-semibold text-white transition-colors hover:bg-accent-hover active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:bg-accent-dark dark:text-[#121C1A] dark:hover:opacity-90 dark:focus-visible:outline-accent-dark"
          >
            Update that entry
          </button>

          {onRemoveFromWishlist && (
            <button
              type="button"
              onClick={onRemoveFromWishlist}
              className="min-h-[48px] w-full rounded-2xl border border-[#DFC0BC] bg-[#F7EAE8]/75 px-4 text-[14px] font-medium text-[#A63D34] transition-colors hover:bg-[#F7EAE8] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B13D33] dark:border-[#4A2E2B] dark:bg-[#2F201E]/75 dark:text-[#E68A82] dark:hover:bg-[#3A2623] dark:focus-visible:outline-[#E68A82]"
            >
              Remove from wishlist
            </button>
          )}

          <button
            type="button"
            onClick={onCancel}
            className="min-h-[48px] w-full rounded-2xl bg-surface-muted px-4 text-[14px] font-medium text-ink transition-colors hover:bg-[#E7E2D8] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:bg-surface-muted-dark dark:text-ink-dark dark:hover:bg-[#332F2A] dark:focus-visible:outline-accent-dark"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
