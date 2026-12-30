import { useEffect, useRef, useState } from 'react';
import { Loader2, Pencil, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import type { Entry } from '../types';
import { formatDisplayDate } from '../utils/date';
import { formatLanguages, formatRuntime, formatSeasonRanges } from '../utils/format';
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
  onRefreshDetails: (entry: Entry, manual: boolean) => Promise<boolean>;
}

function isMissingDescriptionFields(entry: Entry): boolean {
  const hasLanguages = Array.isArray(entry.languages) && entry.languages.length > 0;
  if (entry.type === 'movie') {
    return !entry.runtimeMinutes || !hasLanguages;
  }
  if (entry.type === 'tv') {
    return !entry.totalSeasons || !hasLanguages;
  }
  return !entry.pageCount || !hasLanguages;
}

export function EntryDetailSheet({
  entry,
  isDark,
  onClose,
  onEdit,
  onDelete,
  onRefreshDetails,
}: EntryDetailSheetProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const lazyAttemptedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setConfirmOpen(false);
  }, [entry?.id]);

  // Lazily fetch missing description fields once when opening older entries that have an externalId
  useEffect(() => {
    if (!entry) return;
    if (!entry.externalId.trim()) return;
    if (lazyAttemptedRef.current.has(entry.id)) return;
    if (!isMissingDescriptionFields(entry) && entry.posterUrl) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    lazyAttemptedRef.current.add(entry.id);
    setRefreshing(true);
    void onRefreshDetails(entry, false).finally(() => {
      setRefreshing(false);
    });
  }, [entry, onRefreshDetails]);

  const handleManualRefresh = async () => {
    if (!entry || !entry.externalId.trim() || refreshing) return;
    setRefreshing(true);
    try {
      await onRefreshDetails(entry, true);
    } finally {
      setRefreshing(false);
    }
  };

  const renderDescriptionRows = (item: Entry) => {
    if (item.type === 'movie') {
      return (
        <>
          <div className="flex items-center justify-between gap-4 py-2.5 text-[14px]">
            <span className="text-ink-muted dark:text-ink-muted-dark shrink-0">Runtime</span>
            <span className="font-medium tabular-nums text-right text-ink dark:text-ink-dark">
              {formatRuntime(item.runtimeMinutes)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5 text-[14px]">
            <span className="text-ink-muted dark:text-ink-muted-dark shrink-0">Language</span>
            <span className="font-medium text-right text-ink dark:text-ink-dark">
              {formatLanguages(item.languages)}
            </span>
          </div>
        </>
      );
    }

    if (item.type === 'tv') {
      const totalSeasonsText = item.totalSeasons
        ? `${item.totalSeasons} ${item.totalSeasons === 1 ? 'season' : 'seasons'}${
            item.totalEpisodes ? ` (${item.totalEpisodes} ep.)` : ''
          }`
        : 'Not available';
      const watchedText =
        item.watchedSeasons && item.watchedSeasons.length > 0
          ? formatSeasonRanges(item.watchedSeasons)
          : 'Not recorded';

      return (
        <>
          <div className="flex items-start justify-between gap-4 py-2.5 text-[14px]">
            <span className="text-ink-muted dark:text-ink-muted-dark shrink-0">Seasons</span>
            <div className="flex flex-col items-end gap-0.5 text-right">
              <span className="font-medium text-ink dark:text-ink-dark">
                Watched: {watchedText}
              </span>
              <span className="text-[12px] tabular-nums text-ink-muted dark:text-ink-muted-dark">
                Total: {totalSeasonsText}
              </span>
            </div>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5 text-[14px]">
            <span className="text-ink-muted dark:text-ink-muted-dark shrink-0">Language</span>
            <span className="font-medium text-right text-ink dark:text-ink-dark">
              {formatLanguages(item.languages)}
            </span>
          </div>
        </>
      );
    }

    return (
      <>
        <div className="flex items-center justify-between gap-4 py-2.5 text-[14px]">
          <span className="text-ink-muted dark:text-ink-muted-dark shrink-0">Pages</span>
          <span className="font-medium tabular-nums text-right text-ink dark:text-ink-dark">
            {item.pageCount ? `${item.pageCount} pages` : 'Not available'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 py-2.5 text-[14px]">
          <span className="text-ink-muted dark:text-ink-muted-dark shrink-0">Language</span>
          <span className="font-medium text-right text-ink dark:text-ink-dark">
            {formatLanguages(item.languages)}
          </span>
        </div>
      </>
    );
  };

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
                  hidePlaceholderText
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

            {/* Log metadata rows */}
            <div className="flex flex-col divide-y divide-hairline border-y border-hairline dark:divide-hairline-dark dark:border-hairline-dark">
              <div className="flex items-center justify-between py-2.5 text-[14px]">
                <span className="text-ink-muted dark:text-ink-muted-dark">
                  {entry.type === 'book' ? 'Read on' : 'Watched on'}
                </span>
                <span className="font-medium tabular-nums text-ink dark:text-ink-dark">
                  {formatDisplayDate(entry.consumedAt)}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5 text-[14px]">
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

            {/* Description section */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <p className="text-[12px] font-semibold text-ink-muted dark:text-ink-muted-dark">
                  Description
                </p>
                {refreshing && (
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-muted dark:text-ink-muted-dark">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-accent dark:text-accent-dark" />
                    Updating…
                  </span>
                )}
              </div>
              <div className="flex flex-col divide-y divide-hairline/75 rounded-2xl bg-surface-muted/55 px-3.5 py-0.5 dark:divide-hairline-dark/75 dark:bg-surface-muted-dark/55">
                {renderDescriptionRows(entry)}
              </div>
            </div>

            {/* Remarks */}
            {entry.remarks.trim().length > 0 && (
              <div className="flex flex-col gap-1.5">
                <p className="text-[12px] font-semibold text-ink-muted dark:text-ink-muted-dark">
                  Remarks
                </p>
                <p className="whitespace-pre-wrap text-[15px] leading-[1.6] text-ink dark:text-ink-dark">
                  {entry.remarks}
                </p>
              </div>
            )}

            {/* Refresh details button when entry has an externalId */}
            {entry.externalId.trim().length > 0 && (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void handleManualRefresh()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-hairline bg-transparent px-4 text-[13px] font-medium text-ink-muted transition-colors hover:bg-surface-muted/60 hover:text-ink disabled:opacity-60 dark:border-hairline-dark dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark/60 dark:hover:text-ink-dark"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {refreshing ? 'Refreshing details…' : 'Refresh details'}
              </button>
            )}

            {/* Actions */}
            <div className="grid grid-cols-2 gap-3 pt-0.5">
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
