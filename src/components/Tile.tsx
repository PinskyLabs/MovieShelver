import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { Entry } from '../types';
import {
  buildPosterShadow,
  extractDominantColor,
  getPlaceholderPalette,
} from '../utils/color';
import { formatRuntime, normalizePosterUrl } from '../utils/format';
import { shouldHideItemArtwork } from '../utils/linkState';
import { getEntryPosterCacheKey } from '../utils/posterCache';
import { getRewatchableLabel } from '../utils/summary';
import { BookCover } from './BookCover';
import { PosterImage } from './PosterImage';
import { StarRatingDisplay } from './StarRating';

interface TileProps {
  entry: Entry;
  isDark: boolean;
  onSelect: (entry: Entry) => void;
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

export function Tile({
  entry,
  isDark,
  onSelect,
  showYear = false,
  hideImage = false,
  typeLabel,
}: TileProps) {
  const redoLabel = getRewatchableLabel(entry.type, false);
  const metaBadge = getTileMetaBadge(entry);
  const effectiveHideImage = shouldHideItemArtwork(entry, hideImage);
  const displayYear = showYear ? getTileYear(entry.releaseYear) : null;
  const normalizedUrl = !effectiveHideImage && entry.type !== 'book' ? normalizePosterUrl(entry.posterUrl) : undefined;
  const [posterColor, setPosterColor] = useState<string | null>(null);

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

  const palette = getPlaceholderPalette(entry.title);
  const shadowColor = posterColor ?? (isDark ? palette.darkBg : palette.lightBg);
  const cardShadow = buildPosterShadow(shadowColor, isDark);

  return (
    <button
      type="button"
      onClick={() => onSelect(entry)}
      className="group flex min-w-0 w-full flex-col gap-2 text-left transition-transform duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent dark:focus-visible:outline-accent-dark rounded-2xl"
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
            cacheKey={getEntryPosterCacheKey(entry.id)}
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
            cacheKey={getEntryPosterCacheKey(entry.id)}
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
