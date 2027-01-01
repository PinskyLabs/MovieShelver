import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import {
  ExternalLink,
  Link2,
  Loader2,
  MoreVertical,
  Pencil,
  RefreshCw,
  RotateCcw,
  Share2,
  Star,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import type { Entry } from '../types';
import {
  hasLinkedMetadata,
  isSampleItem,
  isUnresolvedItem,
  shouldHideItemArtwork,
} from '../utils/linkState';
import { formatLongDate } from '../utils/date';
import {
  formatImdbRatingText,
  formatOpenLibraryRatingText,
  formatRuntime,
  formatSeasonRanges,
  formatYearDisplay,
} from '../utils/format';
import { getTypeLabel } from '../utils/summary';
import { BookCover } from './BookCover';
import { BottomSheet } from './BottomSheet';
import { ConfirmDialog } from './ConfirmDialog';
import { PosterImage } from './PosterImage';
import { StarRatingDisplay } from './StarRating';

// Load user-provided official IMDb logo if dropped at src/assets/imdb-logo.svg.
// Does NOT draw or recreate the logo when absent.
const imdbLogoGlob = import.meta.glob('/src/assets/imdb-logo.svg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

export const IMDB_LOGO_URL: string | undefined = Object.values(imdbLogoGlob)[0];

interface EntryDetailSheetProps {
  entry: Entry | null;
  isDark: boolean;
  onClose: () => void;
  onEdit: (entry: Entry) => void;
  onShareCard?: (entry: Entry) => void;
  onChangeLink?: (entry: Entry) => void;
  onUnlink?: (entry: Entry) => void;
  onDelete: (id: string) => void;
  onRefreshDetails: (entry: Entry, manual: boolean) => Promise<boolean>;
  hideImage?: boolean;
  zIndexClass?: string;
}

export function canFetchDetails(entry: Entry): boolean {
  if (isSampleItem(entry) || isUnresolvedItem(entry)) return false;
  return Boolean(
    entry.needsRefresh ||
      entry.externalId.trim() ||
      entry.imdbId?.trim() ||
      entry.olWorkKey?.trim() ||
      entry.title.trim()
  );
}

export function canAutoFetchDetails(entry: Entry): boolean {
  if (isSampleItem(entry) || isUnresolvedItem(entry) || entry.linkState === 'none') {
    return false;
  }
  return entry.type === 'book'
    ? Boolean(entry.olWorkKey?.trim())
    : Boolean(entry.imdbId?.trim());
}

export function isMissingRichFields(entry: Entry): boolean {
  if (entry.needsRefresh) return true;
  if (entry.type === 'book') {
    return (
      (!entry.coverId && !entry.coverEditionKey) ||
      !entry.description ||
      !entry.pageCount ||
      !entry.publisher ||
      !entry.isbn ||
      !entry.subjects?.length ||
      !entry.olRating ||
      !entry.olWorkKey
    );
  }
  return (
    !entry.imdbId ||
    !entry.plot ||
    !entry.runtimeMinutes ||
    !entry.genres?.length ||
    !entry.actors?.length ||
    !entry.imdbRating
  );
}

export async function openExternalUrl(url: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Browser.open({ url });
      return;
    } catch {
      // Fall through to browser open
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function ExpandableText({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const isLong = text.length > 240;

  return (
    <div className="flex flex-col items-start gap-1">
      <p
        className={`whitespace-pre-wrap text-[14.5px] leading-[1.6] text-ink/90 dark:text-ink-dark/90 break-words ${
          !expanded && isLong ? 'line-clamp-4' : ''
        }`}
      >
        {text}
      </p>
      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="text-[13px] font-medium text-accent hover:underline dark:text-accent-dark"
        >
          {expanded ? 'Show less' : 'Read more'}
        </button>
      )}
    </div>
  );
}

export function InfoRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-[14px]">
      <span className="shrink-0 text-ink-muted dark:text-ink-muted-dark">{label}</span>
      <div className="min-w-0 flex-1 text-right font-medium text-ink dark:text-ink-dark break-words">
        {children}
      </div>
    </div>
  );
}

export function ChipList({ items }: { items: string[] }) {
  return (
    <div className="flex flex-wrap justify-end gap-1.5">
      {items.map((item) => (
        <span
          key={item}
          className="inline-flex items-center rounded-lg bg-surface-muted px-2.5 py-1 text-[12px] font-medium text-ink dark:bg-surface-muted-dark dark:text-ink-dark"
        >
          {item}
        </span>
      ))}
    </div>
  );
}

export function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-surface-muted/45 p-3.5 dark:bg-surface-muted-dark/40">
      <div className="flex items-center gap-2 text-[12px] text-ink-muted dark:text-ink-muted-dark">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-accent dark:text-accent-dark" />
        <span>Fetching details…</span>
      </div>
      <div className="flex flex-col gap-2">
        <div className="h-3 w-full animate-pulse rounded bg-[#E5E0D6] dark:bg-[#2F2B25]" />
        <div className="h-3 w-5/6 animate-pulse rounded bg-[#E5E0D6] dark:bg-[#2F2B25]" />
        <div className="h-3 w-2/3 animate-pulse rounded bg-[#E5E0D6] dark:bg-[#2F2B25]" />
      </div>
    </div>
  );
}

export function EntryDetailSheet({
  entry,
  isDark,
  onClose,
  onEdit,
  onShareCard,
  onChangeLink,
  onUnlink,
  onDelete,
  onRefreshDetails,
  hideImage = false,
  zIndexClass = 'z-50',
}: EntryDetailSheetProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [unlinkConfirmOpen, setUnlinkConfirmOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchFailed, setFetchFailed] = useState(false);
  const lazyAttemptedRef = useRef<Set<string>>(new Set());
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setConfirmOpen(false);
    setUnlinkConfirmOpen(false);
    setMenuOpen(false);
    setFetchFailed(false);
  }, [entry?.id]);

  // Close overflow menu on outside tap
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [menuOpen]);

  // Lazily fetch missing rich fields once when opening linked entries
  useEffect(() => {
    if (!entry) return;
    if (!canAutoFetchDetails(entry)) return;
    if (lazyAttemptedRef.current.has(entry.id)) return;
    if (!isMissingRichFields(entry)) return;

    lazyAttemptedRef.current.add(entry.id);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setFetchFailed(true);
      return;
    }

    setRefreshing(true);
    setFetchFailed(false);
    void onRefreshDetails(entry, false)
      .then((ok) => {
        if (!ok) setFetchFailed(true);
      })
      .finally(() => {
        setRefreshing(false);
      });
  }, [entry, onRefreshDetails]);

  const handleRefresh = async (manual: boolean) => {
    if (!entry || !canFetchDetails(entry) || refreshing) return;
    setMenuOpen(false);
    setRefreshing(true);
    setFetchFailed(false);
    try {
      const ok = await onRefreshDetails(entry, manual);
      if (!ok) setFetchFailed(true);
    } finally {
      setRefreshing(false);
    }
  };

  const renderHeaderLabel = (item: Entry): string => {
    const typeLabel = getTypeLabel(item.type);
    const yearDisplay =
      item.type === 'tv'
        ? formatYearDisplay(item.releaseYear)
        : formatYearDisplay(item.releaseYear)?.slice(0, 4) ?? item.releaseYear;
    return yearDisplay ? `${typeLabel} · ${yearDisplay}` : typeLabel;
  };

  const renderSubtitle = (item: Entry): string | undefined => {
    if (item.type === 'movie') {
      return formatRuntime(item.runtimeMinutes);
    }
    if (item.type === 'tv') {
      const parts: string[] = [];
      if (item.totalSeasons && item.totalSeasons > 0) {
        parts.push(`${item.totalSeasons} ${item.totalSeasons === 1 ? 'season' : 'seasons'}`);
      }
      if (item.runtimeMinutes && item.runtimeMinutes > 0) {
        parts.push(`about ${item.runtimeMinutes} min per episode`);
      }
      return parts.length > 0 ? parts.join(' · ') : undefined;
    }
    return undefined;
  };

  const renderSeasonsWatchedSection = (item: Entry) => {
    if (item.type !== 'tv') return null;
    const watched = (item.watchedSeasons ?? [])
      .filter((n) => Number.isInteger(n) && n > 0)
      .sort((a, b) => a - b);
    const total = item.totalSeasons ?? (watched.length > 0 ? Math.max(...watched) : 0);

    if (watched.length === 0 && total <= 0) return null;

    const rangeLabel =
      watched.length > 0
        ? total > 0
          ? `${formatSeasonRanges(watched)} of ${total}`
          : formatSeasonRanges(watched)
        : `${total} ${total === 1 ? 'season' : 'seasons'}`;

    const chipCount = Math.max(total, watched.length > 0 ? Math.max(...watched) : 0);

    return (
      <div className="flex flex-col gap-2.5 border-y border-hairline py-3.5 dark:border-hairline-dark">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark">
            Seasons watched
          </span>
          <span className="text-[14px] font-medium tabular-nums text-ink dark:text-ink-dark">
            {rangeLabel}
          </span>
        </div>

        {chipCount > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: Math.min(chipCount, 30) }, (_, idx) => {
              const num = idx + 1;
              const isWatched = watched.includes(num);
              return (
                <span
                  key={num}
                  className={`inline-flex h-8 min-w-[36px] items-center justify-center rounded-lg px-2 text-[12px] font-semibold tabular-nums ${
                    isWatched
                      ? 'bg-accent text-white dark:bg-accent-dark dark:text-[#121C1A]'
                      : 'bg-surface-muted text-ink-muted/75 dark:bg-surface-muted-dark dark:text-ink-muted-dark/70'
                  }`}
                >
                  S{num}
                </span>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderMoreInfo = (item: Entry) => {
    if (item.type === 'book') {
      const authorsText =
        item.authors && item.authors.length > 0
          ? item.authors.join(', ')
          : item.creator;
      const olRatingText = formatOpenLibraryRatingText(item.olRating, item.olRatingCount);
      const hasAny =
        Boolean(authorsText) ||
        Boolean(item.publisher) ||
        Boolean(item.releaseYear) ||
        Boolean(item.subjects?.length) ||
        Boolean(item.pageCount) ||
        Boolean(item.isbn) ||
        Boolean(olRatingText);

      if (!hasAny) return null;

      return (
        <div className="flex flex-col gap-1.5">
          <h3 className="text-[13px] font-semibold text-ink-muted dark:text-ink-muted-dark">
            More info
          </h3>
          <div className="flex flex-col divide-y divide-hairline/75 rounded-2xl bg-surface-muted/45 px-3.5 py-0.5 dark:divide-hairline-dark/75 dark:bg-surface-muted-dark/45">
            {authorsText && <InfoRow label="Author(s)">{authorsText}</InfoRow>}
            {item.publisher && <InfoRow label="Publisher">{item.publisher}</InfoRow>}
            {item.releaseYear && (
              <InfoRow label="First published">{item.releaseYear}</InfoRow>
            )}
            {item.subjects && item.subjects.length > 0 && (
              <InfoRow label="Subjects">
                <ChipList items={item.subjects.slice(0, 5)} />
              </InfoRow>
            )}
            {item.pageCount && item.pageCount > 0 && (
              <InfoRow label="Pages">
                <span className="tabular-nums">{item.pageCount}</span>
              </InfoRow>
            )}
            {item.isbn && (
              <InfoRow label="ISBN">
                <span className="tabular-nums">{item.isbn}</span>
              </InfoRow>
            )}
            {olRatingText && (
              <InfoRow label="Open Library rating">
                <span className="inline-flex items-center justify-end gap-1.5 tabular-nums">
                  <Star
                    className="h-3.5 w-3.5 shrink-0 fill-accent text-accent dark:fill-accent-dark dark:text-accent-dark"
                    aria-hidden="true"
                  />
                  {olRatingText}
                </span>
              </InfoRow>
            )}
          </div>
        </div>
      );
    }

    // Movie & TV Series
    const writersText =
      item.writers && item.writers.length > 0 ? item.writers.join(', ') : undefined;
    const actorsText =
      item.actors && item.actors.length > 0 ? item.actors.join(', ') : undefined;
    const imdbRatingText = formatImdbRatingText(item.imdbRating, item.imdbVotes);
    const hasAny =
      Boolean(item.director) ||
      Boolean(writersText) ||
      Boolean(actorsText) ||
      Boolean(item.genres?.length) ||
      Boolean(imdbRatingText);

    if (!hasAny) return null;

    return (
      <div className="flex flex-col gap-1.5">
        <h3 className="text-[13px] font-semibold text-ink-muted dark:text-ink-muted-dark">
          More info
        </h3>
        <div className="flex flex-col divide-y divide-hairline/75 rounded-2xl bg-surface-muted/45 px-3.5 py-0.5 dark:divide-hairline-dark/75 dark:bg-surface-muted-dark/45">
          {item.type === 'movie' ? (
            <>
              {item.director && <InfoRow label="Director">{item.director}</InfoRow>}
              {writersText && <InfoRow label="Writer(s)">{writersText}</InfoRow>}
            </>
          ) : (
            <>
              {writersText && <InfoRow label="Creator(s)">{writersText}</InfoRow>}
              {item.director && <InfoRow label="Director">{item.director}</InfoRow>}
            </>
          )}
          {actorsText && <InfoRow label="Actors">{actorsText}</InfoRow>}
          {item.genres && item.genres.length > 0 && (
            <InfoRow label="Genre">
              <ChipList items={item.genres} />
            </InfoRow>
          )}
          {imdbRatingText && (
            <InfoRow label="IMDb rating">
              <span className="inline-flex items-center justify-end gap-1.5 tabular-nums">
                <Star
                  className="h-3.5 w-3.5 shrink-0 fill-[#D4A017] text-[#D4A017] dark:fill-[#F5C518] dark:text-[#F5C518]"
                  aria-hidden="true"
                />
                {imdbRatingText}
              </span>
            </InfoRow>
          )}
        </div>
      </div>
    );
  };

  const renderExternalButton = (item: Entry) => {
    if (item.type === 'book') {
      if (!item.olWorkKey) return null;
      const url = `https://openlibrary.org/works/${item.olWorkKey}`;
      return (
        <button
          type="button"
          onClick={() => void openExternalUrl(url)}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-hairline bg-surface-muted/50 px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-surface-muted active:scale-[0.98] dark:border-hairline-dark dark:bg-surface-muted-dark/50 dark:text-ink-dark dark:hover:bg-surface-muted-dark"
        >
          <span>View on Open Library</span>
          <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
        </button>
      );
    }

    if (!item.imdbId) return null;
    const url = `https://www.imdb.com/title/${item.imdbId}/`;
    return (
      <button
        type="button"
        onClick={() => void openExternalUrl(url)}
        aria-label="View on IMDb"
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-hairline bg-surface-muted/50 px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-surface-muted active:scale-[0.98] dark:border-hairline-dark dark:bg-surface-muted-dark/50 dark:text-ink-dark dark:hover:bg-surface-muted-dark"
      >
        {IMDB_LOGO_URL ? (
          <>
            <img
              src={IMDB_LOGO_URL}
              alt="IMDb"
              className="h-6 w-auto object-contain"
            />
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
          </>
        ) : (
          <>
            <span>View on IMDb</span>
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
          </>
        )}
      </button>
    );
  };

  const sheetHeader = entry ? (
    <div className="flex items-center justify-between px-3 pb-2">
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>

      <div ref={menuRef} className="relative">
        <button
          type="button"
          aria-label="Entry options"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
          className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
        >
          <MoreVertical className="h-5 w-5" aria-hidden="true" />
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute top-12 right-0 z-30 min-w-[184px] overflow-hidden rounded-2xl border border-hairline bg-surface py-1 shadow-[0_12px_32px_rgba(31,29,26,0.16)] dark:border-hairline-dark dark:bg-surface-dark dark:shadow-[0_14px_34px_rgba(0,0,0,0.6)]"
          >
            {canFetchDetails(entry) && (
              <button
                type="button"
                role="menuitem"
                disabled={refreshing}
                onClick={() => void handleRefresh(true)}
                className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-[14px] font-medium text-ink transition-colors hover:bg-surface-muted disabled:opacity-50 dark:text-ink-dark dark:hover:bg-surface-muted-dark"
              >
                <RefreshCw
                  className={`h-4 w-4 shrink-0 text-accent dark:text-accent-dark ${
                    refreshing ? 'animate-spin' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>Refresh details</span>
              </button>
            )}
            {onShareCard && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onShareCard(entry);
                }}
                className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-[14px] font-medium text-ink transition-colors hover:bg-surface-muted dark:text-ink-dark dark:hover:bg-surface-muted-dark"
              >
                <Share2 className="h-4 w-4 shrink-0 text-accent dark:text-accent-dark" aria-hidden="true" />
                <span>Share as card</span>
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onEdit(entry);
              }}
              className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-[14px] font-medium text-ink transition-colors hover:bg-surface-muted dark:text-ink-dark dark:hover:bg-surface-muted-dark"
            >
              <Pencil className="h-4 w-4 shrink-0 text-accent dark:text-accent-dark" aria-hidden="true" />
              <span>Edit</span>
            </button>
            {onChangeLink && !isSampleItem(entry) && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onChangeLink(entry);
                }}
                className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-[14px] font-medium text-ink transition-colors hover:bg-surface-muted dark:text-ink-dark dark:hover:bg-surface-muted-dark"
              >
                <Link2 className="h-4 w-4 shrink-0 text-accent dark:text-accent-dark" aria-hidden="true" />
                <span>{hasLinkedMetadata(entry) ? 'Change linked title' : 'Link to a title'}</span>
              </button>
            )}
            {onUnlink && !isSampleItem(entry) && hasLinkedMetadata(entry) && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setUnlinkConfirmOpen(true);
                }}
                className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-[14px] font-medium text-ink transition-colors hover:bg-surface-muted dark:text-ink-dark dark:hover:bg-surface-muted-dark"
              >
                <Unlink className="h-4 w-4 shrink-0 text-ink-muted dark:text-ink-muted-dark" aria-hidden="true" />
                <span>Unlink</span>
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                setConfirmOpen(true);
              }}
              className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-[14px] font-medium text-[#A63D34] transition-colors hover:bg-[#F7EAE8] dark:text-[#E68A82] dark:hover:bg-[#3A2725]"
            >
              <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Delete</span>
            </button>
          </div>
        )}
      </div>
    </div>
  ) : undefined;

  return (
    <>
      <BottomSheet
        open={entry !== null}
        onClose={onClose}
        title={entry ? `${entry.title} details` : 'Entry details'}
        fullHeight
        header={sheetHeader}
        zIndexClass={zIndexClass}
      >
        {entry && (
          <div className="flex flex-col gap-5 pb-4">
            {/* 1. Header row */}
            <div className="flex items-start gap-4">
              <div className="w-[112px] shrink-0 overflow-hidden rounded-[16px] shadow-[0_6px_18px_rgba(31,29,26,0.12)] dark:shadow-[0_6px_20px_rgba(0,0,0,0.45)]">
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
                    size="sm"
                    loading="eager"
                    hideImage={hideImage || shouldHideItemArtwork(entry)}
                    hidePlaceholderText={!(hideImage || shouldHideItemArtwork(entry))}
                  />
                ) : (
                  <PosterImage
                    title={entry.title}
                    posterUrl={entry.posterUrl}
                    creator={entry.creator}
                    releaseYear={entry.releaseYear}
                    type={entry.type}
                    isDark={isDark}
                    size="sm"
                    loading="eager"
                    hideImage={hideImage || shouldHideItemArtwork(entry)}
                    hidePlaceholderText={!(hideImage || shouldHideItemArtwork(entry))}
                  />
                )}
              </div>

              <div className="flex min-w-0 flex-1 flex-col gap-1.5 pt-0.5">
                <p className="text-[12px] font-medium text-ink-muted dark:text-ink-muted-dark">
                  {renderHeaderLabel(entry)}
                </p>

                <h2 className="font-display text-[22px] font-semibold leading-[1.16] tracking-tight text-ink line-clamp-3 break-words dark:text-ink-dark">
                  {entry.title}
                </h2>

                {entry.type === 'book' ? (
                  <>
                    {(entry.authors?.length ? entry.authors.join(', ') : entry.creator) && (
                      <p className="text-[13px] font-medium text-ink-muted break-words dark:text-ink-muted-dark">
                        {entry.authors?.length ? entry.authors.join(', ') : entry.creator}
                      </p>
                    )}
                    {entry.pageCount && entry.pageCount > 0 && (
                      <p className="text-[13px] tabular-nums text-ink-muted dark:text-ink-muted-dark">
                        {entry.pageCount} pages
                      </p>
                    )}
                  </>
                ) : (
                  renderSubtitle(entry) && (
                    <p className="text-[13px] text-ink-muted break-words dark:text-ink-muted-dark">
                      {renderSubtitle(entry)}
                    </p>
                  )
                )}

                <div className="pt-1">
                  <StarRatingDisplay rating={entry.rating} size="md" />
                </div>
              </div>
            </div>

            {/* Subtle notice for unresolved / unverified entries */}
            {!isSampleItem(entry) && isUnresolvedItem(entry) && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-hairline bg-surface-muted/45 px-3.5 py-2.5 text-[13px] dark:border-hairline-dark dark:bg-surface-muted-dark/45">
                <span className="min-w-0 text-ink-muted dark:text-ink-muted-dark">
                  Details not verified
                </span>
                {onChangeLink && (
                  <button
                    type="button"
                    onClick={() => onChangeLink(entry)}
                    className="shrink-0 rounded-xl bg-accent/12 px-3 py-1.5 text-[12px] font-semibold text-accent transition-colors hover:bg-accent/20 dark:bg-accent-dark/15 dark:text-accent-dark"
                  >
                    Link to the right title
                  </button>
                )}
              </div>
            )}

            {/* Skeleton loader while fetching missing details */}
            {refreshing && <DetailSkeleton />}

            {/* Inline friendly error + Retry */}
            {!refreshing && fetchFailed && canFetchDetails(entry) && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-surface-muted/45 px-3.5 py-2.5 text-[13px] dark:border-hairline-dark dark:bg-surface-muted-dark/45">
                <span className="min-w-0 flex-1 text-ink-muted dark:text-ink-muted-dark">
                  Could not load extra details right now. Showing what is saved.
                </span>
                <button
                  type="button"
                  onClick={() => void handleRefresh(true)}
                  className="shrink-0 rounded-xl bg-accent/12 px-3 py-1.5 text-[12px] font-semibold text-accent transition-colors hover:bg-accent/20 dark:bg-accent-dark/15 dark:text-accent-dark"
                >
                  Retry
                </button>
              </div>
            )}

            {/* 2. Plot / Description */}
            {entry.type === 'book'
              ? entry.description && <ExpandableText text={entry.description} />
              : entry.plot && <ExpandableText text={entry.plot} />}

            {/* TV Series: Seasons watched */}
            {renderSeasonsWatchedSection(entry)}

            {/* 3 & 4. Watched/Read on, Watched/Read in, Re-watchable/Re-readable */}
            <div className="flex flex-col divide-y divide-hairline border-y border-hairline dark:divide-hairline-dark dark:border-hairline-dark">
              <div className="flex flex-col gap-1.5 py-3">
                <div className="flex items-center justify-between gap-4 text-[14px]">
                  <span className="shrink-0 text-ink-muted dark:text-ink-muted-dark">
                    {entry.type === 'book' ? 'Read on' : 'Watched on'}
                  </span>
                  <span className="text-right font-medium tabular-nums text-ink dark:text-ink-dark">
                    {formatLongDate(entry.consumedAt)}
                  </span>
                </div>

                {entry.watchedLanguage && (
                  <div className="flex items-center justify-between gap-4 text-[14px]">
                    <span className="shrink-0 text-ink-muted dark:text-ink-muted-dark">
                      {entry.type === 'book' ? 'Read in' : 'Watched in'}
                    </span>
                    <span className="text-right font-medium text-ink dark:text-ink-dark">
                      {entry.watchedLanguage}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-4 py-3 text-[14px]">
                <span className="shrink-0 text-ink-muted dark:text-ink-muted-dark">
                  {entry.type === 'book' ? 'Re-readable?' : 'Re-watchable?'}
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-ink dark:text-ink-dark">
                  {entry.rewatchable ? (
                    <>
                      <RotateCcw
                        className="h-4 w-4 text-accent dark:text-accent-dark"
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

            {/* 5. Personal Remarks */}
            {entry.remarks.trim().length > 0 && (
              <div className="flex flex-col gap-1.5">
                <h3 className="text-[13px] font-semibold text-ink-muted dark:text-ink-muted-dark">
                  Personal Remarks
                </h3>
                <p className="whitespace-pre-wrap text-[14.5px] leading-[1.6] text-ink dark:text-ink-dark break-words">
                  {entry.remarks}
                </p>
              </div>
            )}

            {/* 6. More info */}
            {renderMoreInfo(entry)}

            {/* 7. External IMDb / Open Library button */}
            {renderExternalButton(entry)}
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

      <ConfirmDialog
        open={unlinkConfirmOpen}
        title="Unlink this title?"
        description="This clears the fetched cover, description, and details. Your rating, date, language, and remarks stay untouched."
        confirmLabel="Unlink"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setUnlinkConfirmOpen(false)}
        onConfirm={() => {
          if (entry && onUnlink) {
            setUnlinkConfirmOpen(false);
            onUnlink(entry);
          }
        }}
      />
    </>
  );
}
