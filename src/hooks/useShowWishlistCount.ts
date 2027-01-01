import { useCallback, useState } from 'react';
import { CONFIG } from '../config';

export function normalizeShowWishlistCount(raw: unknown): boolean {
  return typeof raw === 'boolean' ? raw : true;
}

function readStoredShowWishlistCount(): boolean {
  try {
    const raw = localStorage.getItem(CONFIG.SHOW_WISHLIST_COUNT_STORAGE_KEY);
    if (raw === null) return true;
    return normalizeShowWishlistCount(JSON.parse(raw));
  } catch {
    return true;
  }
}

function writeStoredShowWishlistCount(next: boolean): void {
  try {
    localStorage.setItem(CONFIG.SHOW_WISHLIST_COUNT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export function useShowWishlistCount() {
  const [showWishlistCount, setShowWishlistCountState] = useState<boolean>(
    readStoredShowWishlistCount
  );

  const setShowWishlistCount = useCallback((visible: boolean) => {
    writeStoredShowWishlistCount(visible);
    setShowWishlistCountState(visible);
  }, []);

  const replaceShowWishlistCount = useCallback((raw: unknown) => {
    const next = normalizeShowWishlistCount(raw);
    writeStoredShowWishlistCount(next);
    setShowWishlistCountState(next);
  }, []);

  return {
    showWishlistCount,
    setShowWishlistCount,
    replaceShowWishlistCount,
  };
}
