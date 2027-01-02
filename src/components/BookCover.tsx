import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getBookCoverCandidates, rememberFailedIsbn } from '../utils/bookCover';
import { PosterPlaceholder } from './PosterPlaceholder';

interface BookCoverProps {
  title: string;
  coverId?: number;
  coverEditionKey?: string;
  isbn?: string;
  posterUrl?: string;
  creator?: string;
  releaseYear?: string;
  isDark: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  loading?: 'lazy' | 'eager';
  hidePlaceholderText?: boolean;
  hideImage?: boolean;
}

/**
 * Shared Open Library book cover component used across suggestions, tiles,
 * Timeline stacks, and the book detail sheet.
 *
 * Uses a plain <img> with referrerPolicy="no-referrer" and decoding="async",
 * never setting crossOrigin. Falls through candidates:
 * (a) /b/id/{cover_i}-M.jpg?default=false
 * (b) /b/olid/{cover_edition_key}-M.jpg?default=false
 * (c) /b/isbn/{isbn}-M.jpg?default=false (last resort, remembered if failed while online)
 */
export function BookCover({
  title,
  coverId,
  coverEditionKey,
  isbn,
  posterUrl,
  creator,
  releaseYear,
  isDark,
  size = 'md',
  className = '',
  loading = 'lazy',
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
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setCandidateIndex(0);
  }, [candidatesKey]);

  const activeCandidate = candidates[candidateIndex];
  const activeUrl = activeCandidate?.url;
  const loaded = Boolean(activeUrl && loadedUrl === activeUrl);
  const showImage = !hideImage && Boolean(activeCandidate);
  const showSkeleton = showImage && !loaded;

  const advanceFallback = useCallback(
    (failedCandidate?: { step: 'a' | 'b' | 'c'; url: string }) => {
      const target = failedCandidate ?? activeCandidate;
      if (target?.step === 'c' && (typeof navigator === 'undefined' || navigator.onLine)) {
        rememberFailedIsbn(isbn);
      }
      setCandidateIndex((prev) => prev + 1);
    },
    [activeCandidate, isbn]
  );

  useEffect(() => {
    const img = imgRef.current;
    if (!activeCandidate || !img || !img.complete) return;
    if (img.naturalWidth > 1 && img.naturalHeight > 1) {
      setLoadedUrl(activeCandidate.url);
    } else if (img.naturalWidth === 0 || img.naturalWidth <= 1 || img.naturalHeight <= 1) {
      advanceFallback(activeCandidate);
    }
  }, [activeCandidate, advanceFallback]);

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

      {showImage && activeCandidate && (
        <img
          ref={imgRef}
          key={activeCandidate.url}
          src={activeCandidate.url}
          alt={`${title} cover`}
          loading={loading}
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          onLoad={(event) => {
            const img = event.currentTarget;
            if (img.naturalWidth <= 1 || img.naturalHeight <= 1) {
              advanceFallback(activeCandidate);
              return;
            }
            setLoadedUrl(activeCandidate.url);
          }}
          onError={() => advanceFallback(activeCandidate)}
          className={`pointer-events-none absolute inset-0 h-full w-full select-none object-cover transition-opacity duration-200 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
}
