import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { CONFIG } from '../config';
import { getPosterCacheBySourceUrl, getPosterCacheRecord } from '../db';
import type { Entry } from '../types';
import { getBookCoverCandidates } from './bookCover';
import { getHighResOmdbPosterUrl, normalizePosterUrl } from './format';
import { getEntryPosterCacheKey } from './posterCache';

export type ArtworkLoadMethod = 'cache' | 'direct' | 'proxy' | 'none' | 'failed';

export interface ArtworkLoadResult {
  dataUrl: string | null;
  method: ArtworkLoadMethod;
  sourceUrl?: string;
}

const FETCH_TIMEOUT_MS = 9000;
const artworkDataUrlCache = new Map<string, ArtworkLoadResult>();

function blobToDataUrl(blob: Blob): Promise<string> {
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

async function fetchUrlAsDataUrl(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const blob = await response.blob();
    if (!blob || blob.size < 100) {
      throw new Error('Image response was empty');
    }
    if (blob.type && !blob.type.startsWith('image/')) {
      throw new Error(`Unexpected content type: ${blob.type}`);
    }
    return await blobToDataUrl(blob);
  } finally {
    window.clearTimeout(timer);
  }
}

export function buildShareCardArtworkCandidates(entry: Entry): string[] {
  const urls: string[] = [];
  const pushUnique = (raw?: string) => {
    if (!raw) return;
    const trimmed = raw.trim();
    if (!trimmed || urls.includes(trimmed)) return;
    urls.push(trimmed);
  };

  if (entry.type === 'book') {
    const coverCandidates = getBookCoverCandidates(
      {
        coverId: entry.coverId,
        coverEditionKey: entry.coverEditionKey,
        isbn: entry.isbn,
        posterUrl: entry.posterUrl,
      },
      { includeFailedIsbn: false }
    );
    for (const candidate of coverCandidates) {
      pushUnique(candidate.url);
    }
    pushUnique(normalizePosterUrl(entry.posterUrl));
  } else {
    pushUnique(getHighResOmdbPosterUrl(entry.posterUrl));
    pushUnique(normalizePosterUrl(entry.posterUrl));
  }

  return urls;
}

/**
 * Fetches a single remote artwork URL as a data URL:
 * (a) direct fetch (on Android, CapacitorHttp handles this natively to avoid CORS)
 * (b) web only: retry through images.weserv.nl proxy when USE_IMAGE_PROXY_FALLBACK is true
 * (c) return failed result so the card falls back to generated placeholder art
 */
export async function fetchArtworkUrlAsDataUrl(
  url: string,
  options: { bypassCache?: boolean } = {}
): Promise<ArtworkLoadResult> {
  const cleanUrl = url.trim();
  if (!cleanUrl) {
    return { dataUrl: null, method: 'none' };
  }

  if (!options.bypassCache && artworkDataUrlCache.has(cleanUrl)) {
    return artworkDataUrlCache.get(cleanUrl)!;
  }

  // (a) Direct fetch
  try {
    const dataUrl = await fetchUrlAsDataUrl(cleanUrl);
    const result: ArtworkLoadResult = { dataUrl, method: 'direct', sourceUrl: cleanUrl };
    artworkDataUrlCache.set(cleanUrl, result);
    return result;
  } catch {
    // Fall through to web proxy fallback if enabled
  }

  // (b) Web-only proxy fallback via images.weserv.nl
  if (!Capacitor.isNativePlatform() && CONFIG.USE_IMAGE_PROXY_FALLBACK) {
    const proxyUrl = `${CONFIG.IMAGE_PROXY_BASE_URL}${encodeURIComponent(cleanUrl)}`;
    try {
      const dataUrl = await fetchUrlAsDataUrl(proxyUrl);
      const result: ArtworkLoadResult = { dataUrl, method: 'proxy', sourceUrl: cleanUrl };
      artworkDataUrlCache.set(cleanUrl, result);
      return result;
    } catch {
      // Fall through to failed result
    }
  }

  return { dataUrl: null, method: 'failed', sourceUrl: cleanUrl };
}

export async function loadEntryArtworkDataUrl(entry: Entry): Promise<ArtworkLoadResult> {
  const candidates = buildShareCardArtworkCandidates(entry);

  // Check local posterCache first so share cards work instantly offline
  try {
    const byKey = await getPosterCacheRecord(getEntryPosterCacheKey(entry.id));
    if (byKey?.blob && byKey.blob.size > 0) {
      const dataUrl = await blobToDataUrl(byKey.blob);
      return { dataUrl, method: 'cache', sourceUrl: byKey.sourceUrl };
    }
    for (const url of candidates) {
      const byUrl = await getPosterCacheBySourceUrl(url);
      if (byUrl?.blob && byUrl.blob.size > 0) {
        const dataUrl = await blobToDataUrl(byUrl.blob);
        return { dataUrl, method: 'cache', sourceUrl: byUrl.sourceUrl };
      }
    }
  } catch {
    // Fall through to network fetch
  }

  if (candidates.length === 0) {
    return { dataUrl: null, method: 'none' };
  }

  for (const url of candidates) {
    const result = await fetchArtworkUrlAsDataUrl(url);
    if (result.dataUrl) {
      return result;
    }
  }

  return { dataUrl: null, method: 'failed', sourceUrl: candidates[0] };
}

/**
 * Sanitizes card download/share filename:
 * "MovieShelver" plus the title keeping only letters, digits, spaces, and . _ -
 */
export function buildShareCardFileName(title: string): string {
  const safeTitle = title
    .replace(/[^a-zA-Z0-9 ._-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const base = safeTitle ? `MovieShelver ${safeTitle}` : 'MovieShelver card';
  return `${base}.png`;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = /data:([^;]+);/i.exec(header ?? '');
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(base64 ?? '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function isShareCancelledError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name ?? '') : '';
  const message = 'message' in err ? String((err as { message?: unknown }).message ?? '') : '';
  return (
    name === 'AbortError' ||
    /cancel(l)?ed/i.test(message) ||
    /user aborted/i.test(message) ||
    /share dismissed/i.test(message)
  );
}

/**
 * Shares or downloads the exported PNG card.
 * Returns 'shared' | 'downloaded' | 'cancelled'.
 */
export async function shareOrDownloadCardPng(
  dataUrl: string,
  fileName: string,
  title: string
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (Capacitor.isNativePlatform()) {
    const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    const writeResult = await Filesystem.writeFile({
      path: fileName,
      data: base64Data,
      directory: Directory.Cache,
    });

    try {
      await Share.share({
        title,
        files: [writeResult.uri],
        dialogTitle: 'Share your card',
      });
      return 'shared';
    } catch (err) {
      if (isShareCancelledError(err)) {
        return 'cancelled';
      }
      throw err;
    }
  }

  const blob = dataUrlToBlob(dataUrl);
  const file = new File([blob], fileName, { type: 'image/png' });

  const canShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] });

  if (canShareFiles) {
    try {
      await navigator.share({
        files: [file],
        title,
      });
      return 'shared';
    } catch (err) {
      if (isShareCancelledError(err)) {
        return 'cancelled';
      }
      // Fall through to download if web share is blocked/fails unexpectedly
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  return 'downloaded';
}
