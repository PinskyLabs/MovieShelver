import { useCallback, useState } from 'react';
import { CONFIG } from '../config';
import type { EntryType, ImageVisibilitySettings } from '../types';

export const DEFAULT_IMAGE_VISIBILITY: ImageVisibilitySettings = {
  movie: true,
  tv: true,
  book: true,
};

export function normalizeImageVisibility(raw: unknown): ImageVisibilitySettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_IMAGE_VISIBILITY };
  }
  const obj = raw as Record<string, unknown>;
  return {
    movie: typeof obj.movie === 'boolean' ? obj.movie : true,
    tv: typeof obj.tv === 'boolean' ? obj.tv : true,
    book: typeof obj.book === 'boolean' ? obj.book : true,
  };
}

function readStoredVisibility(): ImageVisibilitySettings {
  try {
    const raw = localStorage.getItem(CONFIG.IMAGE_VISIBILITY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_IMAGE_VISIBILITY };
    return normalizeImageVisibility(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_IMAGE_VISIBILITY };
  }
}

function writeStoredVisibility(next: ImageVisibilitySettings): void {
  try {
    localStorage.setItem(CONFIG.IMAGE_VISIBILITY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export function useImageVisibility() {
  const [imageVisibility, setImageVisibility] =
    useState<ImageVisibilitySettings>(readStoredVisibility);

  const setTypeImageVisible = useCallback((type: EntryType, visible: boolean) => {
    setImageVisibility((prev) => {
      const next: ImageVisibilitySettings = { ...prev, [type]: visible };
      writeStoredVisibility(next);
      return next;
    });
  }, []);

  const replaceImageVisibility = useCallback((raw: unknown) => {
    const next = normalizeImageVisibility(raw);
    writeStoredVisibility(next);
    setImageVisibility(next);
  }, []);

  return {
    imageVisibility,
    setTypeImageVisible,
    replaceImageVisibility,
  };
}
