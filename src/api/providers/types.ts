import type { ProviderId } from '../../types';

/**
 * Normalized item shape returned by OMDb and Open Library provider modules.
 */
export interface NormalizedMediaItem {
  title: string;
  releaseYear?: string;
  posterUrl?: string;
  creator?: string;
  runtimeMinutes?: number;
  totalSeasons?: number;
  totalEpisodes?: number;
  pageCount?: number;
  languages: string[];
  source: ProviderId;
  externalId: string;

  // Movie & TV rich metadata (OMDb)
  imdbId?: string;
  plot?: string;
  director?: string;
  writers?: string[];
  actors?: string[];
  genres?: string[];
  imdbRating?: string;
  imdbVotes?: string;

  // Book rich metadata (Open Library)
  description?: string;
  publisher?: string;
  isbn?: string;
  coverId?: number;
  coverEditionKey?: string;
  subjects?: string[];
  olRating?: number;
  olRatingCount?: number;
  authors?: string[];
  olWorkKey?: string;
}

export class ProviderNetworkError extends Error {
  public readonly timedOut: boolean;

  constructor(message: string, timedOut = false) {
    super(message);
    this.name = 'ProviderNetworkError';
    this.timedOut = timedOut;
  }
}

export class ProviderAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderAuthError';
  }
}

export class ProviderLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderLimitError';
  }
}

/**
 * Wraps fetch with a per-request timeout while preserving caller AbortSignals.
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs: number
): Promise<Response> {
  const timeoutController = new AbortController();
  let didTimeout = false;

  const timer = window.setTimeout(() => {
    didTimeout = true;
    timeoutController.abort();
  }, timeoutMs);

  const callerSignal = init.signal;
  const onCallerAbort = () => timeoutController.abort();

  if (callerSignal) {
    if (callerSignal.aborted) {
      window.clearTimeout(timer);
      throw new DOMException('Aborted', 'AbortError');
    }
    callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  }

  try {
    return await fetch(url, {
      ...init,
      signal: timeoutController.signal,
    });
  } catch (err) {
    if (callerSignal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (didTimeout) {
      throw new ProviderNetworkError('Request timed out.', true);
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ProviderNetworkError('Request was aborted.', true);
    }
    throw new ProviderNetworkError(
      err instanceof Error ? err.message : 'Network request failed.',
      false
    );
  } finally {
    window.clearTimeout(timer);
    if (callerSignal) {
      callerSignal.removeEventListener('abort', onCallerAbort);
    }
  }
}

export function extractYear(dateStr?: string): string | undefined {
  if (!dateStr) return undefined;
  const match = /(\d{4})/.exec(dateStr);
  return match ? match[1] : undefined;
}
