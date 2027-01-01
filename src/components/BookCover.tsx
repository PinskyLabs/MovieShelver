import { useEffect, useMemo, useState } from 'react';
import { getBookCoverCandidates, rememberFailedIsbn } from '../utils/bookCover';
import { useCachedPosterUrl } from '../utils/posterCache';
import { PosterPlaceholder } from './PosterPlaceholder';

interface BookCoverProps {
  title: string;
  coverId?: number;
  coverEditionKey?: string;
  isbn?: string;
  posterUrl?: string;
  cacheKey?: string;
  creator?: string;
  releaseYear?: string;
  isDark: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  hidePlaceholderText?: boolean;
  hideImage?: boolean;
}

/**
 * Shared Open Library book cover component used across suggestions, tiles,
 * Timeline stacks, and the book detail sheet.
 *
 * Checks local IndexedDB posterCache first, falling back to plain <img>
 * candidates with referrerPolicy="no-referrer", loading="lazy", and
 * decoding="async" (never setting crossOrigin):
 * (a) /b/id/{cover_i}-M.jpg?default=false
 * (b) /b/olid/{cover_edition_key}-M.jpg?default=false
 * (c) /b/isbn/{isbn}-M.jpg?default=false (last resort, remembered if failed)
 */
export function BookCover({
  title,
  coverId,
  coverEditionKey,
  isbn,
  posterUrl,
  cacheKey,
  creator,
  releaseYear,
  isDark,
  size = 'md',
  className = '',
  hidePlaceholderText = false,
  hideImage = false,
}: BookCoverProps) {
  const candidates = useMemo(
    () =>
      hideImage
        ? []
        : getBookCoverCandidates({
            coverId,
            coverEditionKey,
            isbn,
            posterUrl,
          }),
    [hideImage, coverId, coverEditionKey, isbn, posterUrl]
  );

  const candidatesKey = candidates.map((c) => c.url).join('|');
  const [candidateIndex, setCandidateIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setCandidateIndex(0);
    setLoaded(false);
  }, [candidatesKey]);

  const activeCandidate = candidates[candidateIndex];
  const resolvedUrl = useCachedPosterUrl(cacheKey, activeCandidate?.url, hideImage);
  const isBlobUrl = Boolean(resolvedUrl?.startsWith('blob:'));
  const showImage = !hideImage && Boolean(resolvedUrl);
  const showSkeleton = showImage && !loaded;

  useEffect(() => {
    setLoaded(false);
  }, [resolvedUrl]);

  const advanceFallback = () => {
    if (!isBlobUrl && activeCandidate?.step === 'c') {
      rememberFailedIsbn(isbn);
    }
    setLoaded(false);
    if (!isBlobUrl) {
      setCandidateIndex((prev) => prev + 1);
    }
  };

  return (
    <div
      className={`relative aspect-[2/3] w-full overflow-hidden bg-surface-muted dark:bg-surface-muted-dark ${className}`}
    >
      <PosterPlaceholder
        title={title}
        creator={creator}
        releaseYear={releaseYear}
        type="book"
        size={size}
        isDark={isDark}
        hideText={hidePlaceholderText}
      />

      {showSkeleton && (
        <div
          aria-hidden="true"
          className="absolute inset-0 animate-pulse bg-[#E5E0D6]/85 dark:bg-[#2B2722]/85"
        />
      )}

      {showImage && resolvedUrl && (
        <img
          key={resolvedUrl}
          src={resolvedUrl}
          alt={`${title} cover`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={(event) => {
            const img = event.currentTarget;
            if (img.naturalWidth <= 1 || img.naturalHeight <= 1) {
              advanceFallback();
              return;
            }
            setLoaded(true);
          }}
          onError={advanceFallback}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
}
