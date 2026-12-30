import { useEffect, useState } from 'react';
import type { EntryType } from '../types';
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
}: PosterImageProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [posterUrl]);

  const showImage = Boolean(posterUrl) && !failed;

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
      />

      {showImage && (
        <img
          src={posterUrl}
          alt={`${title} poster`}
          loading={loading}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
}
