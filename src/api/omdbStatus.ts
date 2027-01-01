import { useSyncExternalStore } from 'react';
import { CONFIG } from '../config';

export type OmdbStatusKind = 'ok' | 'limit' | 'invalid_key';

export interface OmdbStatusState {
  kind: OmdbStatusKind;
  message: string | null;
  updatedAt: string | null;
}

export const OMDB_LIMIT_BANNER_MESSAGE =
  'OMDb daily limit reached, posters and details will fill in tomorrow';

export const OMDB_KEY_BANNER_MESSAGE = 'OMDb key is missing or invalid';

const STORAGE_KEY = 'movieshelver:omdbStatus';

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function readInitialStatus(): OmdbStatusState {
  if (!CONFIG.OMDB_API_KEY) {
    return {
      kind: 'invalid_key',
      message: OMDB_KEY_BANNER_MESSAGE,
      updatedAt: new Date().toISOString(),
    };
  }
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        kind?: OmdbStatusKind;
        date?: string;
        updatedAt?: string;
      };
      if (parsed.date === getTodayDateString()) {
        if (parsed.kind === 'limit') {
          return {
            kind: 'limit',
            message: OMDB_LIMIT_BANNER_MESSAGE,
            updatedAt: parsed.updatedAt ?? null,
          };
        }
        if (parsed.kind === 'invalid_key') {
          return {
            kind: 'invalid_key',
            message: OMDB_KEY_BANNER_MESSAGE,
            updatedAt: parsed.updatedAt ?? null,
          };
        }
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { kind: 'ok', message: null, updatedAt: null };
}

let currentStatus: OmdbStatusState = readInitialStatus();
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function persist(kind: OmdbStatusKind, updatedAt: string): void {
  try {
    if (kind === 'ok') {
      sessionStorage.removeItem(STORAGE_KEY);
    } else {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ kind, date: getTodayDateString(), updatedAt })
      );
    }
  } catch {
    // Ignore storage errors
  }
}

export function getOmdbStatus(): OmdbStatusState {
  return currentStatus;
}

export function setOmdbStatus(kind: OmdbStatusKind): void {
  const updatedAt = new Date().toISOString();
  const message =
    kind === 'limit'
      ? OMDB_LIMIT_BANNER_MESSAGE
      : kind === 'invalid_key'
        ? OMDB_KEY_BANNER_MESSAGE
        : null;

  if (currentStatus.kind === kind && currentStatus.message === message) {
    return;
  }

  currentStatus = { kind, message, updatedAt };
  persist(kind, updatedAt);
  emit();
}

export function subscribeOmdbStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useOmdbStatus(): OmdbStatusState {
  return useSyncExternalStore(subscribeOmdbStatus, getOmdbStatus, getOmdbStatus);
}
