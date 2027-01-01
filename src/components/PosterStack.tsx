import type { Entry, EntryType } from '../types';
import { shouldHideItemArtwork } from '../utils/linkState';
import { getEntryPosterCacheKey } from '../utils/posterCache';
import { sortForPosterStack } from '../utils/sort';
import { BookCover } from './BookCover';
import { PosterImage } from './PosterImage';

interface PosterStackProps {
  entries: Entry[];
  type: EntryType;
  label: string;
  isDark: boolean;
  onClick: () => void;
  hideImage?: boolean;
}

export function PosterStack({
  entries,
  type,
  label,
  isDark,
  onClick,
  hideImage = false,
}: PosterStackProps) {
  const sorted = sortForPosterStack(entries);
  const top = sorted[0];
  const second = sorted[1];
  const third = sorted[2];
  const count = entries.length;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={count === 0}
      aria-label={`${label}: ${count} ${count === 1 ? 'entry' : 'entries'}`}
      className={`group flex w-full flex-col items-center rounded-[20px] px-2.5 pt-3.5 pb-3 text-center transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:focus-visible:outline-accent-dark ${
        count > 0
          ? 'bg-surface shadow-[0_2px_10px_rgba(31,29,26,0.05)] hover:shadow-[0_4px_14px_rgba(31,29,26,0.09)] active:scale-[0.97] dark:bg-surface-dark dark:shadow-[0_2px_10px_rgba(0,0,0,0.3)]'
          : 'bg-surface-muted/70 opacity-75 cursor-default dark:bg-surface-muted-dark/55'
      }`}
    >
      {/* Fanned card stack container */}
      <div className="relative mx-auto mb-3 aspect-[4/5] w-full max-w-[92px]">
        {count === 0 ? (
          <div className="flex h-full w-full flex-col items-center justify-center rounded-xl border border-dashed border-[#CFC8BC] dark:border-[#3D3831]">
            <div className="flex items-end gap-1 opacity-45">
              <div className="h-6 w-2 rounded-[2px] bg-[#BDB6A9] dark:bg-[#4D473F]" />
              <div className="h-8 w-2.5 rounded-[2px] bg-[#BDB6A9] dark:bg-[#4D473F]" />
              <div className="h-5 w-2 rounded-[2px] bg-[#BDB6A9] dark:bg-[#4D473F]" />
            </div>
            <div className="mt-1 h-[2.5px] w-10 rounded-full bg-[#BDB6A9] opacity-55 dark:bg-[#4D473F]" />
          </div>
        ) : (
          <>
            {/* Third card (furthest back) */}
            {third && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-[13%] top-[2%] bottom-[12%] origin-bottom overflow-hidden rounded-[9px] opacity-80 shadow-[0_2px_6px_rgba(0,0,0,0.12)] transition-transform duration-200 group-hover:translate-x-[5px] group-hover:rotate-[10deg] dark:shadow-[0_3px_10px_rgba(0,0,0,0.5)]"
                style={{ transform: 'translate(9px, -2px) rotate(8deg) scale(0.86)' }}
              >
                {type === 'book' ? (
                  <BookCover
                    title={third.title}
                    coverId={third.coverId}
                    coverEditionKey={third.coverEditionKey}
                    isbn={third.isbn}
                    posterUrl={third.posterUrl}
                    cacheKey={getEntryPosterCacheKey(third.id)}
                    isDark={isDark}
                    size="xs"
                    hideImage={shouldHideItemArtwork(third, hideImage)}
                    className="!h-full !w-full !aspect-auto"
                  />
                ) : (
                  <PosterImage
                    title={third.title}
                    posterUrl={third.posterUrl}
                    cacheKey={getEntryPosterCacheKey(third.id)}
                    type={type}
                    isDark={isDark}
                    size="xs"
                    loading="lazy"
                    hideImage={shouldHideItemArtwork(third, hideImage)}
                    className="!h-full !w-full !aspect-auto"
                  />
                )}
              </div>
            )}

            {/* Second card (middle behind) */}
            {second && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-[12%] top-[4%] bottom-[8%] origin-bottom overflow-hidden rounded-[9px] opacity-90 shadow-[0_2px_7px_rgba(0,0,0,0.14)] transition-transform duration-200 group-hover:-translate-x-[5px] group-hover:-rotate-[9deg] dark:shadow-[0_3px_10px_rgba(0,0,0,0.5)]"
                style={{ transform: 'translate(-8px, -1px) rotate(-7deg) scale(0.91)' }}
              >
                {type === 'book' ? (
                  <BookCover
                    title={second.title}
                    coverId={second.coverId}
                    coverEditionKey={second.coverEditionKey}
                    isbn={second.isbn}
                    posterUrl={second.posterUrl}
                    cacheKey={getEntryPosterCacheKey(second.id)}
                    isDark={isDark}
                    size="xs"
                    hideImage={shouldHideItemArtwork(second, hideImage)}
                    className="!h-full !w-full !aspect-auto"
                  />
                ) : (
                  <PosterImage
                    title={second.title}
                    posterUrl={second.posterUrl}
                    cacheKey={getEntryPosterCacheKey(second.id)}
                    type={type}
                    isDark={isDark}
                    size="xs"
                    loading="lazy"
                    hideImage={shouldHideItemArtwork(second, hideImage)}
                    className="!h-full !w-full !aspect-auto"
                  />
                )}
              </div>
            )}

            {/* Top card (highest-rated, fully visible) */}
            {top && (
              <div className="relative z-10 mx-auto h-full w-[78%] overflow-hidden rounded-[10px] shadow-[0_4px_12px_rgba(31,29,26,0.16)] ring-1 ring-black/5 transition-transform duration-200 group-hover:-translate-y-0.5 dark:shadow-[0_6px_16px_rgba(0,0,0,0.55)] dark:ring-white/10">
                {type === 'book' ? (
                  <BookCover
                    title={top.title}
                    coverId={top.coverId}
                    coverEditionKey={top.coverEditionKey}
                    isbn={top.isbn}
                    posterUrl={top.posterUrl}
                    cacheKey={getEntryPosterCacheKey(top.id)}
                    creator={top.creator}
                    releaseYear={top.releaseYear}
                    isDark={isDark}
                    size="sm"
                    hideImage={shouldHideItemArtwork(top, hideImage)}
                    className="!h-full !w-full !aspect-auto"
                  />
                ) : (
                  <PosterImage
                    title={top.title}
                    posterUrl={top.posterUrl}
                    cacheKey={getEntryPosterCacheKey(top.id)}
                    creator={top.creator}
                    releaseYear={top.releaseYear}
                    type={type}
                    isDark={isDark}
                    size="sm"
                    loading="lazy"
                    hideImage={shouldHideItemArtwork(top, hideImage)}
                    className="!h-full !w-full !aspect-auto"
                  />
                )}
              </div>
            )}
          </>
        )}
      </div>

      <span className="text-[13px] font-semibold leading-tight text-ink dark:text-ink-dark whitespace-nowrap">
        {label}
      </span>
      <span className="mt-0.5 text-[12px] font-medium tabular-nums text-ink-muted dark:text-ink-muted-dark">
        {count}
      </span>
    </button>
  );
}
