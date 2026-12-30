import { CONFIG } from '../../config';
import type { ProviderId } from '../../types';

interface BreakerState {
  consecutiveFailures: number;
  openUntil: number; // epoch ms; 0 when closed
}

function readState(): BreakerState {
  try {
    const raw = localStorage.getItem(CONFIG.TMDB_BREAKER_STORAGE_KEY);
    if (!raw) return { consecutiveFailures: 0, openUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<BreakerState>;
    return {
      consecutiveFailures:
        typeof parsed.consecutiveFailures === 'number' && parsed.consecutiveFailures >= 0
          ? parsed.consecutiveFailures
          : 0,
      openUntil:
        typeof parsed.openUntil === 'number' && parsed.openUntil >= 0 ? parsed.openUntil : 0,
    };
  } catch {
    return { consecutiveFailures: 0, openUntil: 0 };
  }
}

function writeState(state: BreakerState): void {
  try {
    localStorage.setItem(CONFIG.TMDB_BREAKER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

export function isTmdbBreakerOpen(): boolean {
  const state = readState();
  if (state.openUntil <= 0) return false;
  if (Date.now() < state.openUntil) return true;
  // Cooldown expired: close breaker so TMDB gets another try
  writeState({ consecutiveFailures: 0, openUntil: 0 });
  return false;
}

export function getTmdbBreakerRemainingMs(): number {
  const state = readState();
  const remaining = state.openUntil - Date.now();
  return remaining > 0 ? remaining : 0;
}

export function recordTmdbFailure(): { opened: boolean } {
  const state = readState();
  const nextFailures = state.consecutiveFailures + 1;
  if (nextFailures >= CONFIG.TMDB_FAILURE_THRESHOLD) {
    writeState({
      consecutiveFailures: nextFailures,
      openUntil: Date.now() + CONFIG.TMDB_BREAKER_COOLDOWN_MS,
    });
    return { opened: true };
  }
  writeState({ consecutiveFailures: nextFailures, openUntil: 0 });
  return { opened: false };
}

export function recordTmdbSuccess(): void {
  const state = readState();
  if (state.consecutiveFailures !== 0 || state.openUntil !== 0) {
    writeState({ consecutiveFailures: 0, openUntil: 0 });
  }
}

export function resetTmdbBreaker(): void {
  writeState({ consecutiveFailures: 0, openUntil: 0 });
}

export function getActiveProviders(): {
  movie: ProviderId;
  tv: ProviderId;
  book: ProviderId;
  tmdbBreakerOpen: boolean;
  breakerRemainingMinutes: number;
} {
  const breakerOpen = isTmdbBreakerOpen();
  const tmdbUsable = CONFIG.TMDB_KEY_TYPE !== 'missing' && !breakerOpen;
  const remainingMs = getTmdbBreakerRemainingMs();
  const remainingMinutes = remainingMs > 0 ? Math.ceil(remainingMs / 60000) : 0;

  return {
    movie: tmdbUsable ? 'tmdb' : CONFIG.OMDB_API_KEY ? 'omdb' : 'tmdb',
    tv: tmdbUsable ? 'tmdb' : 'tvmaze',
    book: 'openlibrary',
    tmdbBreakerOpen: breakerOpen,
    breakerRemainingMinutes: remainingMinutes,
  };
}
