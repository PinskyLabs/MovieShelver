import { useEffect, useState } from 'react';
import { Pencil, RotateCcw, Trash2 } from 'lucide-react';
import type { Entry } from '../types';
import { formatDisplayDate } from '../utils/date';
import { getRewatchableLabel, getTypeLabel } from '../utils/summary';
import { BottomSheet } from './BottomSheet';
import { ConfirmDialog } from './ConfirmDialog';
import { PosterImage } from './PosterImage';
import { StarRatingDisplay } from './StarRating';

interface EntryDetailSheetProps {
  entry: Entry | null;
  isDark: boolean;
  onClose: () => void;
  onEdit: (entry: Entry) => void;
  onDelete: (id: string) => void;
}

export function EntryDetailSheet({
  entry,
  isDark,
  onClose,
  onEdit,
  onDelete,
}: EntryDetailSheetProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    setConfirmOpen(false);
  }, [entry?.id]);

  return (
    <>
      <BottomSheet
        open={entry !== null}
        onClose={onClose}
        title={entry ? `${entry.title} details` : 'Entry details'}
      >
        {entry && (
          <div className="flex flex-col gap-5">
            {/* Hero poster + identity */}
            <div className="flex gap-4">
              <div className="w-[116px] shrink-0 overflow-hidden rounded-[16px] shadow-[0_6px_18px_rgba(31,29,26,0.12)] dark:shadow-[0_6px_20px_rgba(0,0,0,0.45)]">
                <PosterImage
                  title={entry.title}
                  posterUrl={entry.posterUrl}
                  creator={entry.creator}
                  releaseYear={entry.releaseYear}
                  type={entry.type}
                  isDark={isDark}
                  size="sm"
                  loading="eager"
                />
              </div>

              <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
                <p className="text-[12px] font-medium text-ink-muted dark:text-ink-muted-dark">
                  {getTypeLabel(entry.type)}
                  {entry.releaseYear ? ` · ${entry.releaseYear}` : ''}
                </p>

                <h2 className="font-display text-[22px] font-semibold leading-[1.18] tracking-tight text-ink dark:text-ink-dark break-words">
                  {entry.title}
                </h2>

                {entry.creator && (
                  <p className="text-[13px] text-ink-muted dark:text-ink-muted-dark">
                    {entry.creator}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5">
                  <StarRatingDisplay rating={entry.rating} size="md" />
                  <span className="text-[12px] font-medium tabular-nums text-ink-muted dark:text-ink-muted-dark">
                    {entry.rating}/5
                  </span>
                </div>
              </div>
            </div>

            {/* Clean metadata rows */}
            <div className="flex flex-col divide-y divide-hairline border-y border-hairline dark:divide-hairline-dark dark:border-hairline-dark">
              <div className="flex items-center justify-between py-3 text-[14px]">
                <span className="text-ink-muted dark:text-ink-muted-dark">
                  {entry.type === 'book' ? 'Read on' : 'Watched on'}
                </span>
                <span className="font-medium tabular-nums text-ink dark:text-ink-dark">
                  {formatDisplayDate(entry.consumedAt)}
                </span>
              </div>

              <div className="flex items-center justify-between py-3 text-[14px]">
                <span className="text-ink-muted dark:text-ink-muted-dark">
                  {getRewatchableLabel(entry.type, false)}
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-ink dark:text-ink-dark">
                  {entry.rewatchable ? (
                    <>
                      <RotateCcw
                        className="h-3.5 w-3.5 text-accent dark:text-accent-dark"
                        strokeWidth={2.2}
                        aria-hidden="true"
                      />
                      Yes
                    </>
                  ) : (
                    'No'
                  )}
                </span>
              </div>
            </div>

            {/* Remarks */}
            {entry.remarks.trim().length > 0 && (
              <div className="flex flex-col gap-1.5">
                <p className="text-[12px] font-medium text-ink-muted dark:text-ink-muted-dark">
                  Remarks
                </p>
                <p className="whitespace-pre-wrap text-[15px] leading-[1.6] text-ink dark:text-ink-dark">
                  {entry.remarks}
                </p>
              </div>
            )}

            {/* Actions */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => onEdit(entry)}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-[14px] font-semibold text-white transition-colors duration-150 hover:bg-accent-hover active:scale-[0.98] dark:bg-accent-dark dark:text-[#121C1A] dark:hover:opacity-90"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                Edit
              </button>

              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-surface-muted px-4 text-[14px] font-semibold text-[#A63D34] transition-colors duration-150 hover:bg-[#EFE1DF] active:scale-[0.98] dark:bg-surface-muted-dark dark:text-[#E68A82] dark:hover:bg-[#3A2725]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      <ConfirmDialog
        open={confirmOpen}
        title="Delete entry?"
        description={
          entry
            ? `Remove "${entry.title}" from your shelf? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          if (entry) {
            setConfirmOpen(false);
            onDelete(entry.id);
          }
        }}
      />
    </>
  );
}
