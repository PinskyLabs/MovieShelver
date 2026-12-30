import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { Entry } from '../types';
import {
  buildPosterShadow,
  extractDominantColor,
  getPlaceholderPalette,
} from '../utils/color';
import { normalizePosterUrl } from '../utils/format';
import { getRewatchableLabel } from '../utils/summary';
import { PosterImage } from './PosterImage';
import { StarRatingDisplay } from './StarRating';

interface TileProps {
  entry: Entry;
  isDark: boolean;
  onSelect: (entry: Entry) => void;
}

function getTvSeasonBadge(entry: Entry): string | null {
  if (entry.type !== 'tv') return null;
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

export function Tile({ entry, isDark, onSelect }: TileProps) {
  const redoLabel = getRewatchableLabel(entry.type, false);
  const seasonLabel = getTvSeasonBadge(entry);
  const normalizedUrl = normalizePosterUrl(entry.posterUrl);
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
      className="group flex flex-col gap-2 text-left transition-transform duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent dark:focus-visible:outline-accent-dark rounded-2xl"
    >
      <div
        className="relative w-full overflow-hidden rounded-[18px] transition-shadow duration-300"
        style={{ boxShadow: cardShadow }}
      >
        <PosterImage
          title={entry.title}
          posterUrl={entry.posterUrl}
          creator={entry.creator}
          releaseYear={entry.releaseYear}
          type={entry.type}
          isDark={isDark}
          size="md"
          loading="lazy"
        />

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

      <div className="flex flex-col gap-1 px-0.5">
        <h3 className="line-clamp-2 text-[14px] font-semibold leading-[1.3] text-ink dark:text-ink-dark">
          {entry.title}
        </h3>
        <StarRatingDisplay rating={entry.rating} size="sm" />
        {seasonLabel && (
          <span className="text-[11px] font-medium tabular-nums text-ink-muted dark:text-ink-muted-dark">
            {seasonLabel}
          </span>
        )}
      </div>
    </button>
  );
}
