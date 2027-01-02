import { useEffect, useRef, useState } from 'react';
import type { EntryType } from '../types';
import { normalizePosterUrl } from '../utils/format';
import { PosterPlaceholder } from './PosterPlaceholder';

interface PosterImageProps {
  title: string;
  posterUrl?: string;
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
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const failed = Boolean(normalizedUrl && failedUrl === normalizedUrl);
  const loaded = Boolean(normalizedUrl && loadedUrl === normalizedUrl);

  useEffect(() => {
    const img = imgRef.current;
    if (!normalizedUrl || !img || !img.complete) return;
    if (img.naturalWidth > 1 && img.naturalHeight > 1) {
      setLoadedUrl(normalizedUrl);
    } else if (img.naturalWidth === 0 || img.naturalWidth <= 1 || img.naturalHeight <= 1) {
      setFailedUrl(normalizedUrl);
    }
  }, [normalizedUrl]);

  const showImage = !hideImage && Boolean(normalizedUrl) && !failed;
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

      {showImage && normalizedUrl && (
        <img
          ref={imgRef}
          key={normalizedUrl}
          src={normalizedUrl}
          alt={`${title} poster`}
          loading={loading}
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          onLoad={(event) => {
            const img = event.currentTarget;
            if (img.naturalWidth <= 1 || img.naturalHeight <= 1) {
              setFailedUrl(normalizedUrl);
              return;
            }
            setLoadedUrl(normalizedUrl);
          }}
          onError={() => setFailedUrl(normalizedUrl)}
          className={`pointer-events-none absolute inset-0 h-full w-full select-none object-cover transition-opacity duration-200 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
}
