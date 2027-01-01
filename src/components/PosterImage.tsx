import { useEffect, useState } from 'react';
import type { EntryType } from '../types';
import { normalizePosterUrl } from '../utils/format';
import { useCachedPosterUrl } from '../utils/posterCache';
import { PosterPlaceholder } from './PosterPlaceholder';

interface PosterImageProps {
  title: string;
  posterUrl?: string;
  cacheKey?: string;
  creator?: string;
  releaseYear?: string;
  type?: EntryType;
  isDark: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  loading?: 'lazy' | 'eager';
  hidePlaceholderText?: boolean;
  hideImage?: boolean;
}

export function PosterImage({
  title,
  posterUrl,
  cacheKey,
  creator,
  releaseYear,
  type,
  isDark,
  size = 'md',
  className = '',
  loading = 'lazy',
  hidePlaceholderText = false,
  hideImage = false,
}: PosterImageProps) {
  const normalizedUrl = hideImage ? undefined : normalizePosterUrl(posterUrl);
  const resolvedUrl = useCachedPosterUrl(cacheKey, normalizedUrl, hideImage);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [resolvedUrl]);

  const showImage = !hideImage && Boolean(resolvedUrl) && !failed;
  const showSkeleton = showImage && !loaded;

  return (
    <div
      className={`relative aspect-[2/3] w-full overflow-hidden bg-surface-muted dark:bg-surface-muted-dark ${className}`}
    >
      <PosterPlaceholder
        title={title}
        creator={creator}
        releaseYear={releaseYear}
        type={type}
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

      {showImage && (
        <img
          src={resolvedUrl}
          alt={`${title} poster`}
          loading={loading}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={(event) => {
            const img = event.currentTarget;
            if (img.naturalWidth <= 1 || img.naturalHeight <= 1) {
              setFailed(true);
              return;
            }
            setLoaded(true);
          }}
          onError={() => setFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
}
