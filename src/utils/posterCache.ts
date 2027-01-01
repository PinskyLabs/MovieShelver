import { Capacitor } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { CONFIG } from '../config';
import {
  getPosterCacheBySourceUrl,
  getPosterCacheRecord,
  putPosterCacheRecord,
} from '../db';
import type { Entry, ImageVisibilitySettings, PosterCacheRecord, WishlistItem } from '../types';
import { getBookCoverCandidates } from './bookCover';
import { getHighResOmdbPosterUrl, normalizePosterUrl } from './format';
import { isSampleItem } from './linkState';

const FETCH_TIMEOUT_MS = 10000;
const DEFAULT_MAX_WIDTH = 600;
const DEFAULT_JPEG_QUALITY = 0.85;

export class PosterFetchError extends Error {
  status?: number;
  blocked?: boolean;
  url: string;

  constructor(
    message: string,
    options: { url: string; status?: number; blocked?: boolean }
  ) {
    super(message);
    this.name = 'PosterFetchError';
    this.url = options.url;
    this.status = options.status;
    this.blocked = options.blocked;
  }
}

export interface PosterBlobFetchResult {
  blob: Blob;
  method: 'direct' | 'proxy';
  sourceUrl: string;
}

export function getEntryPosterCacheKey(id: string): string {
  return `entry:${id}`;
}

export function getWishlistPosterCacheKey(id: string): string {
  return `wishlist:${id}`;
}

// Pub/sub so mounted image components update immediately when a poster finishes caching
const keyListeners = new Map<string, Set<() => void>>();
const globalListeners = new Set<() => void>();

export function subscribePosterCache(
  cacheKey: string | undefined,
  listener: () => void
): () => void {
  if (cacheKey) {
    let set = keyListeners.get(cacheKey);
    if (!set) {
      set = new Set();
      keyListeners.set(cacheKey, set);
    }
    set.add(listener);
    return () => {
      const current = keyListeners.get(cacheKey);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        keyListeners.delete(cacheKey);
      }
    };
  }
  globalListeners.add(listener);
  return () => {
    globalListeners.delete(listener);
  };
}

export function notifyPosterCache(cacheKey?: string): void {
  if (cacheKey) {
    const set = keyListeners.get(cacheKey);
    if (set) {
      for (const listener of set) {
        listener();
      }
    }
  }
  for (const listener of globalListeners) {
    listener();
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result === 'string' && result.startsWith('data:image/')) {
        resolve(result);
      } else {
        reject(new Error('Invalid image data'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image blob'));
    reader.readAsDataURL(blob);
  });
}

function loadBlobIntoImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode image blob'));
    };
    img.src = objectUrl;
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((out) => resolve(out), 'image/jpeg', quality);
  });
}

/**
 * Resizes an image blob to at most `maxWidth` px wide and encodes as JPEG.
 * Falls back to the original blob if decoding or canvas export is unavailable.
 */
export async function resizeImageBlob(
  blob: Blob,
  maxWidth = DEFAULT_MAX_WIDTH,
  quality = DEFAULT_JPEG_QUALITY
): Promise<Blob> {
  if (typeof document === 'undefined') return blob;

  try {
    let sourceWidth = 0;
    let sourceHeight = 0;
    let drawSource: CanvasImageSource | null = null;
    let closeBitmap: (() => void) | null = null;

    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(blob);
        sourceWidth = bitmap.width;
        sourceHeight = bitmap.height;
        drawSource = bitmap;
        closeBitmap = () => {
          try {
            bitmap.close();
          } catch {
            // Ignore close errors
          }
        };
      } catch {
        // Fallback to HTMLImageElement below
      }
    }

    if (!drawSource) {
      const img = await loadBlobIntoImage(blob);
      sourceWidth = img.naturalWidth || img.width;
      sourceHeight = img.naturalHeight || img.height;
      drawSource = img;
    }

    if (sourceWidth <= 0 || sourceHeight <= 0) {
      closeBitmap?.();
      return blob;
    }

    const scale = sourceWidth > maxWidth ? maxWidth / sourceWidth : 1;
    const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
    const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      closeBitmap?.();
      return blob;
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(drawSource, 0, 0, targetWidth, targetHeight);
    closeBitmap?.();

    const jpegBlob = await canvasToJpegBlob(canvas, quality);
    if (jpegBlob && jpegBlob.size > 0) {
      return jpegBlob;
    }
    return blob;
  } catch {
    return blob;
  }
}

async function fetchSingleBlob(url: string): Promise<Blob> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) {
      throw new PosterFetchError(`HTTP ${response.status}`, {
        url,
        status: response.status,
      });
    }
    const blob = await response.blob();
    if (!blob || blob.size < 100) {
      throw new PosterFetchError('Empty image response', { url });
    }
    if (blob.type && !blob.type.startsWith('image/')) {
      throw new PosterFetchError(`Unexpected content type (${blob.type})`, { url });
    }
    return blob;
  } catch (err) {
    if (err instanceof PosterFetchError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new PosterFetchError('Request timed out', { url, blocked: false });
    }
    // Browser CORS/network block surfaces as TypeError
    throw new PosterFetchError(
      err instanceof Error ? err.message : 'Blocked or network error',
      { url, blocked: true }
    );
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Fetches a poster image as a Blob:
 * - On Android/native Capacitor, uses fetch (CapacitorHttp handles it natively without CORS).
 * - On web, tries direct fetch first, then images.weserv.nl proxy when USE_IMAGE_PROXY_FALLBACK is true.
 */
export async function fetchPosterBlob(url: string): Promise<PosterBlobFetchResult> {
  const cleanUrl = url.trim();
  if (!cleanUrl) {
    throw new PosterFetchError('Missing URL', { url: cleanUrl });
  }

  let directError: PosterFetchError | null = null;
  try {
    const blob = await fetchSingleBlob(cleanUrl);
    return { blob, method: 'direct', sourceUrl: cleanUrl };
  } catch (err) {
    directError =
      err instanceof PosterFetchError
        ? err
        : new PosterFetchError('Blocked or network error', {
            url: cleanUrl,
            blocked: true,
          });
  }

  // Web-only proxy fallback for CORS-blocked images
  if (!Capacitor.isNativePlatform() && CONFIG.USE_IMAGE_PROXY_FALLBACK) {
    const proxyUrl = `${CONFIG.IMAGE_PROXY_BASE_URL}${encodeURIComponent(cleanUrl)}`;
    try {
      const blob = await fetchSingleBlob(proxyUrl);
      return { blob, method: 'proxy', sourceUrl: cleanUrl };
    } catch (proxyErr) {
      if (directError?.status) {
        throw directError;
      }
      if (proxyErr instanceof PosterFetchError && proxyErr.status) {
        throw proxyErr;
      }
      throw directError;
    }
  }

  throw directError;
}

export function formatPosterFetchErrorReason(err: unknown): string {
  if (err instanceof PosterFetchError) {
    if (typeof err.status === 'number') {
      return `Link failed to load (${err.status})`;
    }
    if (err.blocked) {
      return 'Link failed to load (blocked)';
    }
    return `Link failed to load (${err.message})`;
  }
  return 'Link failed to load (blocked)';
}

export function getItemPosterCandidates(
  item: Pick<Entry | WishlistItem, 'type' | 'posterUrl' | 'coverId' | 'coverEditionKey' | 'isbn'>
): string[] {
  const urls: string[] = [];
  const pushUnique = (raw?: string) => {
    if (!raw) return;
    const trimmed = raw.trim();
    if (!trimmed || urls.includes(trimmed)) return;
    urls.push(trimmed);
  };

  if (item.type === 'book') {
    const candidates = getBookCoverCandidates(
      {
        coverId: item.coverId,
        coverEditionKey: item.coverEditionKey,
        isbn: item.isbn,
        posterUrl: item.posterUrl,
      },
      { includeFailedIsbn: false }
    );
    for (const candidate of candidates) {
      pushUnique(candidate.url);
    }
    pushUnique(normalizePosterUrl(item.posterUrl));
  } else {
    pushUnique(getHighResOmdbPosterUrl(item.posterUrl));
    pushUnique(normalizePosterUrl(item.posterUrl));
  }

  return urls;
}

export interface CacheItemPosterResult {
  status: 'cached' | 'already_cached' | 'skipped' | 'no_url' | 'failed';
  sourceUrl?: string;
  error?: PosterFetchError;
  reason?: string;
}

const inFlightCacheKeys = new Set<string>();

/**
 * Downloads, resizes (~600px wide JPEG quality 0.85), and stores an entry or wishlist
 * item's poster in IndexedDB `posterCache`.
 * Respects `imageVisibility`: when hidden for the item's type, skips downloading/caching.
 * Never clears `posterUrl` on failure.
 */
export async function cacheItemPoster(
  item: Entry | WishlistItem,
  kind: 'entry' | 'wishlist',
  options?: {
    force?: boolean;
    imageVisibility?: ImageVisibilitySettings;
  }
): Promise<CacheItemPosterResult> {
  if (isSampleItem(item) || item.linkState === 'unresolved') {
    return { status: 'skipped' };
  }

  if (options?.imageVisibility && !options.imageVisibility[item.type]) {
    return { status: 'skipped' };
  }

  const key =
    kind === 'entry'
      ? getEntryPosterCacheKey(item.id)
      : getWishlistPosterCacheKey(item.id);

  const candidates = getItemPosterCandidates(item);
  if (candidates.length === 0) {
    return { status: 'no_url' };
  }

  if (!options?.force) {
    const existing = await getPosterCacheRecord(key);
    if (
      existing &&
      existing.blob &&
      existing.blob.size > 0 &&
      candidates.includes(existing.sourceUrl)
    ) {
      return { status: 'already_cached', sourceUrl: existing.sourceUrl };
    }
  }

  if (inFlightCacheKeys.has(key)) {
    return { status: 'skipped' };
  }

  inFlightCacheKeys.add(key);
  try {
    let lastError: PosterFetchError | undefined;
    for (const url of candidates) {
      try {
        const fetched = await fetchPosterBlob(url);
        const resized = await resizeImageBlob(
          fetched.blob,
          DEFAULT_MAX_WIDTH,
          DEFAULT_JPEG_QUALITY
        );
        const record: PosterCacheRecord = {
          key,
          blob: resized,
          sourceUrl: url,
          savedAt: new Date().toISOString(),
        };
        await putPosterCacheRecord(record);
        notifyPosterCache(key);
        return { status: 'cached', sourceUrl: url };
      } catch (err) {
        lastError =
          err instanceof PosterFetchError
            ? err
            : new PosterFetchError('Blocked or network error', {
                url,
                blocked: true,
              });
      }
    }

    return {
      status: 'failed',
      sourceUrl: candidates[0],
      error: lastError,
      reason: formatPosterFetchErrorReason(lastError),
    };
  } finally {
    inFlightCacheKeys.delete(key);
  }
}

/**
 * React hook that returns an object URL for the cached poster blob if available,
 * falling back to `fallbackUrl` only when there is no cached copy.
 * Automatically revokes created object URLs on unmount or when the source changes.
 */
export function useCachedPosterUrl(
  cacheKey: string | undefined,
  fallbackUrl: string | undefined,
  disabled = false
): string | undefined {
  const [resolvedUrl, setResolvedUrl] = useState<string | undefined>(() => {
    if (disabled) return undefined;
    if (!cacheKey && fallbackUrl) return fallbackUrl;
    return undefined;
  });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (disabled || !cacheKey) return;
    return subscribePosterCache(cacheKey, () => {
      setVersion((v) => v + 1);
    });
  }, [cacheKey, disabled]);

  useEffect(() => {
    if (disabled) {
      setResolvedUrl(undefined);
      return;
    }

    if (!cacheKey && !fallbackUrl) {
      setResolvedUrl(undefined);
      return;
    }

    let cancelled = false;
    let activeObjectUrl: string | null = null;

    const load = async () => {
      try {
        let record: PosterCacheRecord | null = null;
        if (cacheKey) {
          record = await getPosterCacheRecord(cacheKey);
        }
        if (!record && fallbackUrl) {
          record = await getPosterCacheBySourceUrl(fallbackUrl);
        }

        if (cancelled) return;

        if (record?.blob && record.blob.size > 0) {
          activeObjectUrl = URL.createObjectURL(record.blob);
          setResolvedUrl(activeObjectUrl);
        } else {
          setResolvedUrl(fallbackUrl);
        }
      } catch {
        if (!cancelled) {
          setResolvedUrl(fallbackUrl);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
      if (activeObjectUrl) {
        URL.revokeObjectURL(activeObjectUrl);
        activeObjectUrl = null;
      }
    };
  }, [cacheKey, fallbackUrl, disabled, version]);

  return disabled ? undefined : resolvedUrl;
}
