import { CONFIG } from '../config';
import { normalizePosterUrl } from './format';

export interface BookCoverSource {
  coverId?: number;
  coverEditionKey?: string;
  isbn?: string;
  posterUrl?: string;
}

export interface BookCoverCandidate {
  step: 'a' | 'b' | 'c';
  label: string;
  url: string;
}

const FAILED_ISBN_STORAGE_KEY = 'movieshelver:failedBookIsbns';
const MAX_FAILED_ISBNS = 200;

let failedIsbnCache: Set<string> | null = null;

function loadFailedIsbns(): Set<string> {
  if (failedIsbnCache) return failedIsbnCache;
  const next = new Set<string>();
  try {
    const raw = localStorage.getItem(FAILED_ISBN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === 'string' && item.trim()) {
            next.add(item.trim().toUpperCase());
          }
        }
      }
    }
  } catch {
    // Ignore storage errors
  }
  failedIsbnCache = next;
  return next;
}

function persistFailedIsbns(set: Set<string>): void {
  try {
    const values = Array.from(set).slice(-MAX_FAILED_ISBNS);
    localStorage.setItem(FAILED_ISBN_STORAGE_KEY, JSON.stringify(values));
  } catch {
    // Ignore storage errors
  }
}

export function sanitizeIsbn(raw?: string): string | undefined {
  if (!raw) return undefined;
  const first = raw.split(/[,\s;]+/).find((part) => part.trim().length > 0);
  if (!first) return undefined;
  const cleaned = first.replace(/[^0-9Xx]/g, '').toUpperCase();
  if (cleaned.length === 10 || cleaned.length === 13) {
    return cleaned;
  }
  return undefined;
}

export function pickFirstIsbn(rawList?: string[]): string | undefined {
  if (!Array.isArray(rawList)) return undefined;
  for (const raw of rawList) {
    const clean = sanitizeIsbn(raw);
    if (clean) return clean;
  }
  return undefined;
}

export function extractCoverIdFromPosterUrl(url?: string): number | undefined {
  if (!url) return undefined;
  const match = /covers\.openlibrary\.org\/b\/id\/(\d+)/i.exec(url);
  if (!match) return undefined;
  const parsed = Number(match[1]);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export function extractCoverEditionKeyFromPosterUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const match = /covers\.openlibrary\.org\/b\/olid\/(OL\d+M)/i.exec(url);
  return match ? match[1] : undefined;
}

export function hasFailedIsbn(isbn?: string): boolean {
  const clean = sanitizeIsbn(isbn);
  if (!clean) return false;
  return loadFailedIsbns().has(clean);
}

export function rememberFailedIsbn(isbn?: string): void {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const clean = sanitizeIsbn(isbn);
  if (!clean) return;
  const set = loadFailedIsbns();
  if (set.has(clean)) return;
  set.add(clean);
  persistFailedIsbns(set);
}

export function buildCoverIdUrl(coverId?: number): string | undefined {
  if (!coverId || !Number.isInteger(coverId) || coverId <= 0) return undefined;
  return `${CONFIG.OPEN_LIBRARY_COVER_URL}/${coverId}-M.jpg?default=false`;
}

export function buildCoverOlidUrl(coverEditionKey?: string): string | undefined {
  const clean = coverEditionKey?.trim();
  if (!clean || !/^OL\d+M$/i.test(clean)) return undefined;
  return `https://covers.openlibrary.org/b/olid/${clean}-M.jpg?default=false`;
}

export function buildCoverIsbnUrl(isbn?: string): string | undefined {
  const clean = sanitizeIsbn(isbn);
  if (!clean) return undefined;
  return `https://covers.openlibrary.org/b/isbn/${clean}-M.jpg?default=false`;
}

/**
 * Single source of truth for Open Library book cover fallback order:
 * (a) cover_i -> /b/id/{cover_i}-M.jpg?default=false
 * (b) cover_edition_key -> /b/olid/{cover_edition_key}-M.jpg?default=false
 * (c) isbn (first ISBN only, last resort, remembered if failed) -> /b/isbn/{isbn}-M.jpg?default=false
 */
export function getBookCoverCandidates(
  source: BookCoverSource,
  options: { includeFailedIsbn?: boolean } = {}
): BookCoverCandidate[] {
  const candidates: BookCoverCandidate[] = [];
  const seenUrls = new Set<string>();
  const pushUnique = (candidate: BookCoverCandidate | null) => {
    if (!candidate || seenUrls.has(candidate.url)) return;
    seenUrls.add(candidate.url);
    candidates.push(candidate);
  };

  const resolvedCoverId =
    source.coverId && Number.isInteger(source.coverId) && source.coverId > 0
      ? source.coverId
      : extractCoverIdFromPosterUrl(source.posterUrl);
  const coverIdUrl = buildCoverIdUrl(resolvedCoverId);
  if (coverIdUrl) {
    pushUnique({
      step: 'a',
      label: 'cover_i',
      url: coverIdUrl,
    });
  }

  const resolvedOlid =
    source.coverEditionKey?.trim() || extractCoverEditionKeyFromPosterUrl(source.posterUrl);
  const olidUrl = buildCoverOlidUrl(resolvedOlid);
  if (olidUrl) {
    pushUnique({
      step: 'b',
      label: 'cover_edition_key',
      url: olidUrl,
    });
  }

  const cleanIsbn = sanitizeIsbn(source.isbn);
  if (cleanIsbn && (options.includeFailedIsbn || !hasFailedIsbn(cleanIsbn))) {
    const isbnUrl = buildCoverIsbnUrl(cleanIsbn);
    if (isbnUrl) {
      pushUnique({
        step: 'c',
        label: 'isbn',
        url: isbnUrl,
      });
    }
  }

  // Fallback to a valid stored posterUrl only when no Open Library ID candidates matched
  const normalizedFallback = normalizePosterUrl(source.posterUrl);
  if (candidates.length === 0 && normalizedFallback) {
    pushUnique({
      step: 'a',
      label: 'posterUrl',
      url: normalizedFallback,
    });
  }

  return candidates;
}

function loadPlainImage(
  url: string,
  timeoutMs: number
): Promise<{ ok: boolean; width?: number; height?: number; reason?: string }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    // Explicitly never set crossOrigin on cover images
    let settled = false;

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, reason: 'timed out' });
    }, timeoutMs);

    img.onload = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (img.naturalWidth <= 1 || img.naturalHeight <= 1) {
        resolve({ ok: false, reason: 'returned 1×1 placeholder' });
      } else {
        resolve({ ok: true, width: img.naturalWidth, height: img.naturalHeight });
      }
    };

    img.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve({ ok: false, reason: 'failed to load' });
    };

    img.src = url;
  });
}

export interface BookCoverProbeResult {
  ok: boolean;
  succeededStep?: 'a' | 'b' | 'c';
  finalUrl?: string;
  failedSteps: Array<{ step: 'a' | 'b' | 'c'; url: string; reason: string }>;
  detail: string;
}

/**
 * Runs the exact same fallback order as <BookCover /> (a -> b -> c) using a plain
 * Image without crossOrigin and reports full diagnostic details.
 */
export async function probeBookCover(
  source: BookCoverSource,
  timeoutMs = 8000
): Promise<BookCoverProbeResult> {
  const candidates = getBookCoverCandidates(source, { includeFailedIsbn: false });
  const failedSteps: Array<{ step: 'a' | 'b' | 'c'; url: string; reason: string }> = [];

  if (candidates.length === 0) {
    const skippedIsbn = sanitizeIsbn(source.isbn);
    const reason =
      skippedIsbn && hasFailedIsbn(skippedIsbn)
        ? `No cover_i or cover_edition_key; ISBN ${skippedIsbn} was previously marked failed.`
        : 'No cover_i, cover_edition_key, or valid ISBN available.';
    return {
      ok: false,
      failedSteps,
      detail: reason,
    };
  }

  for (const candidate of candidates) {
    const res = await loadPlainImage(candidate.url, timeoutMs);
    if (res.ok) {
      const priorFailures =
        failedSteps.length > 0
          ? ` (after ${failedSteps.map((f) => `${f.step} failed`).join(', ')})`
          : '';
      return {
        ok: true,
        succeededStep: candidate.step,
        finalUrl: candidate.url,
        failedSteps,
        detail: `Step (${candidate.step}) succeeded (${res.width}×${res.height}px)${priorFailures}: ${candidate.url}`,
      };
    }

    if (candidate.step === 'c') {
      rememberFailedIsbn(source.isbn);
    }
    failedSteps.push({
      step: candidate.step,
      url: candidate.url,
      reason: res.reason ?? 'failed to load',
    });
  }

  const last = failedSteps[failedSteps.length - 1];
  const summary = failedSteps
    .map((f) => `(${f.step}) ${f.reason}: ${f.url}`)
    .join(' | ');
  return {
    ok: false,
    finalUrl: last?.url,
    failedSteps,
    detail: `All steps failed — ${summary}`,
  };
}
