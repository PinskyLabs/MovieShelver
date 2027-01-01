import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  ImageOff,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useOmdbStatus } from '../api/omdbStatus';
import { getOmdbDetailsByImdbId } from '../api/providers/omdb';
import { ProviderAuthError, ProviderLimitError } from '../api/providers/types';
import { fetchEntryDetails } from '../api/suggestions';
import { CONFIG } from '../config';
import {
  db,
  getCachedOmdbDetails,
  getPosterCacheRecord,
  updateEntryFields,
  updateWishlistItemFields,
} from '../db';
import type { Entry, ImageVisibilitySettings, WishlistItem } from '../types';
import { normalizePosterUrl } from '../utils/format';
import { isSampleItem } from '../utils/linkState';
import {
  cacheItemPoster,
  formatPosterFetchErrorReason,
  getEntryPosterCacheKey,
  getItemPosterCandidates,
  getWishlistPosterCacheKey,
} from '../utils/posterCache';
import { getTypeLabel } from '../utils/summary';

export type PosterCheckStatus =
  | 'cached_ok'
  | 'no_poster_omdb'
  | 'link_missing'
  | 'link_failed'
  | 'not_linked';

export interface PosterCheckRow {
  key: string;
  id: string;
  kind: 'entry' | 'wishlist';
  title: string;
  type: Entry['type'];
  status: PosterCheckStatus;
  reason: string;
  imdbId?: string;
  olWorkKey?: string;
  isSample?: boolean;
  visibilityOff?: boolean;
}

interface PosterCheckPageProps {
  imageVisibility: ImageVisibilitySettings;
  onClose: () => void;
  onOpenEntry: (entryId: string) => void;
  onOpenWishlist: (itemId: string) => void;
  registerCloseGuard?: (guard: () => void) => void;
}

async function waitOneSecond(lastRequestAtRef: React.MutableRefObject<number>): Promise<void> {
  const elapsed = Date.now() - lastRequestAtRef.current;
  if (lastRequestAtRef.current > 0 && elapsed < 1000) {
    await new Promise((resolve) => window.setTimeout(resolve, 1000 - elapsed));
  }
  lastRequestAtRef.current = Date.now();
}

export function PosterCheckPage({
  imageVisibility,
  onClose,
  onOpenEntry,
  onOpenWishlist,
  registerCloseGuard,
}: PosterCheckPageProps) {
  const omdbStatus = useOmdbStatus();
  const [rows, setRows] = useState<PosterCheckRow[]>([]);
  const [scanning, setScanning] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(
    null
  );
  const [showCachedOk, setShowCachedOk] = useState(false);
  const [retryNote, setRetryNote] = useState<string | null>(null);
  const cancelledRef = useRef(false);
  const lastNetworkAtRef = useRef(0);

  useEffect(() => {
    registerCloseGuard?.(onClose);
  }, [registerCloseGuard, onClose]);

  useEffect(() => {
    cancelledRef.current = false;
    return () => {
      cancelledRef.current = true;
    };
  }, []);

  const inspectItem = useCallback(
    async (
      item: Entry | WishlistItem,
      kind: 'entry' | 'wishlist'
    ): Promise<PosterCheckRow> => {
      const cacheKey =
        kind === 'entry'
          ? getEntryPosterCacheKey(item.id)
          : getWishlistPosterCacheKey(item.id);
      const isSample = isSampleItem(item);
      const visibilityOff = !imageVisibility[item.type];

      const cached = await getPosterCacheRecord(cacheKey);
      if (cached?.blob && cached.blob.size > 0) {
        return {
          key: cacheKey,
          id: item.id,
          kind,
          title: item.title,
          type: item.type,
          status: 'cached_ok',
          reason: 'Cached OK',
          imdbId: item.imdbId,
          olWorkKey: item.olWorkKey,
          isSample,
          visibilityOff,
        };
      }

      if (isSample || item.linkState === 'unresolved') {
        return {
          key: cacheKey,
          id: item.id,
          kind,
          title: item.title,
          type: item.type,
          status: 'not_linked',
          reason: 'Not linked',
          imdbId: item.imdbId,
          olWorkKey: item.olWorkKey,
          isSample,
          visibilityOff,
        };
      }

      const hasExternalId =
        item.type === 'book'
          ? Boolean(item.olWorkKey?.trim())
          : Boolean(item.imdbId?.trim());
      const candidates = getItemPosterCandidates(item);

      if (!hasExternalId && candidates.length === 0) {
        return {
          key: cacheKey,
          id: item.id,
          kind,
          title: item.title,
          type: item.type,
          status: 'not_linked',
          reason: 'Not linked',
          imdbId: item.imdbId,
          olWorkKey: item.olWorkKey,
          visibilityOff,
        };
      }

      if (candidates.length === 0) {
        if (item.type !== 'book' && item.imdbId?.trim()) {
          const cachedOmdb = await getCachedOmdbDetails(item.imdbId.trim());
          if (cachedOmdb && !normalizePosterUrl(cachedOmdb.posterUrl)) {
            return {
              key: cacheKey,
              id: item.id,
              kind,
              title: item.title,
              type: item.type,
              status: 'no_poster_omdb',
              reason: 'No poster at OMDb (N/A)',
              imdbId: item.imdbId,
              visibilityOff,
            };
          }
        }
        return {
          key: cacheKey,
          id: item.id,
          kind,
          title: item.title,
          type: item.type,
          status: 'link_missing',
          reason: 'Link missing',
          imdbId: item.imdbId,
          olWorkKey: item.olWorkKey,
          visibilityOff,
        };
      }

      if (visibilityOff) {
        return {
          key: cacheKey,
          id: item.id,
          kind,
          title: item.title,
          type: item.type,
          status: 'link_failed',
          reason: 'Not cached (images hidden in Settings)',
          imdbId: item.imdbId,
          olWorkKey: item.olWorkKey,
          visibilityOff: true,
        };
      }

      // Not cached yet; attempt to download & cache once while scanning
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return {
          key: cacheKey,
          id: item.id,
          kind,
          title: item.title,
          type: item.type,
          status: 'link_failed',
          reason: 'Link failed to load (blocked)',
          imdbId: item.imdbId,
          olWorkKey: item.olWorkKey,
          visibilityOff,
        };
      }

      await waitOneSecond(lastNetworkAtRef);
      const cacheRes = await cacheItemPoster(item, kind, { imageVisibility });
      if (cacheRes.status === 'cached' || cacheRes.status === 'already_cached') {
        return {
          key: cacheKey,
          id: item.id,
          kind,
          title: item.title,
          type: item.type,
          status: 'cached_ok',
          reason: 'Cached OK',
          imdbId: item.imdbId,
          olWorkKey: item.olWorkKey,
          visibilityOff,
        };
      }

      if (cacheRes.status === 'no_url') {
        return {
          key: cacheKey,
          id: item.id,
          kind,
          title: item.title,
          type: item.type,
          status: 'link_missing',
          reason: 'Link missing',
          imdbId: item.imdbId,
          olWorkKey: item.olWorkKey,
          visibilityOff,
        };
      }

      return {
        key: cacheKey,
        id: item.id,
        kind,
        title: item.title,
        type: item.type,
        status: 'link_failed',
        reason: cacheRes.reason ?? formatPosterFetchErrorReason(cacheRes.error),
        imdbId: item.imdbId,
        olWorkKey: item.olWorkKey,
        visibilityOff,
      };
    },
    [imageVisibility]
  );

  const runScan = useCallback(async () => {
    setScanning(true);
    setRetryNote(null);
    const [entries, wishlist] = await Promise.all([db.entries.toArray(), db.wishlist.toArray()]);
    const allTargets: Array<{ item: Entry | WishlistItem; kind: 'entry' | 'wishlist' }> = [
      ...entries.map((item) => ({ item, kind: 'entry' as const })),
      ...wishlist.map((item) => ({ item, kind: 'wishlist' as const })),
    ];

    const collected: PosterCheckRow[] = [];
    setProgress({ done: 0, total: allTargets.length, label: 'Scanning posters…' });

    for (let i = 0; i < allTargets.length; i += 1) {
      if (cancelledRef.current) break;
      const target = allTargets[i];
      setProgress({
        done: i,
        total: allTargets.length,
        label: `Checking ${target.item.title}`,
      });
      const row = await inspectItem(target.item, target.kind);
      collected.push(row);
      setRows([...collected]);
    }

    if (!cancelledRef.current) {
      setProgress(null);
      setScanning(false);
    }
  }, [inspectItem]);

  useEffect(() => {
    void runScan();
  }, [runScan]);

  const handleRetryFailed = useCallback(async () => {
    if (retrying || scanning) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setRetryNote('You are offline. Reconnect to retry failed posters.');
      return;
    }

    const targets = rows.filter(
      (row) =>
        !row.isSample &&
        !row.visibilityOff &&
        (row.status === 'link_failed' ||
          row.status === 'link_missing' ||
          row.status === 'no_poster_omdb') &&
        (row.imdbId?.trim() || row.olWorkKey?.trim())
    );

    if (targets.length === 0) {
      setRetryNote('No retryable linked items found.');
      return;
    }

    setRetrying(true);
    setRetryNote(null);
    let stoppedReason: string | null = null;
    let fixedCount = 0;

    for (let i = 0; i < targets.length; i += 1) {
      if (cancelledRef.current) break;
      const target = targets[i];
      setProgress({
        done: i,
        total: targets.length,
        label: `Retrying ${target.title}`,
      });

      const currentItem =
        target.kind === 'entry'
          ? await db.entries.get(target.id)
          : await db.wishlist.get(target.id);
      if (!currentItem) continue;

      let updatedItem: Entry | WishlistItem = currentItem;

      try {
        if (currentItem.type !== 'book' && currentItem.imdbId?.trim()) {
          await waitOneSecond(lastNetworkAtRef);
          const freshDetails = await getOmdbDetailsByImdbId(currentItem.imdbId.trim(), undefined, {
            bypassCache: true,
          });
          if (freshDetails) {
            const nextPosterUrl =
              normalizePosterUrl(freshDetails.posterUrl) ?? currentItem.posterUrl;
            const patch = {
              metaTitle: freshDetails.metaTitle ?? freshDetails.title ?? currentItem.metaTitle,
              posterUrl: nextPosterUrl,
              releaseYear: currentItem.releaseYear ?? freshDetails.releaseYear,
              plot: currentItem.plot ?? freshDetails.plot,
              runtimeMinutes: currentItem.runtimeMinutes ?? freshDetails.runtimeMinutes,
              totalSeasons:
                currentItem.type === 'tv'
                  ? currentItem.totalSeasons ?? freshDetails.totalSeasons
                  : undefined,
              genres:
                currentItem.genres && currentItem.genres.length > 0
                  ? currentItem.genres
                  : freshDetails.genres,
              imdbRating: currentItem.imdbRating ?? freshDetails.imdbRating,
              imdbVotes: currentItem.imdbVotes ?? freshDetails.imdbVotes,
            };
            if (target.kind === 'entry') {
              await updateEntryFields(currentItem.id, patch);
            } else {
              await updateWishlistItemFields(currentItem.id, patch);
            }
            updatedItem = { ...currentItem, ...patch };

            if (!normalizePosterUrl(freshDetails.posterUrl)) {
              setRows((prev) =>
                prev.map((row) =>
                  row.key === target.key
                    ? { ...row, status: 'no_poster_omdb', reason: 'No poster at OMDb (N/A)' }
                    : row
                )
              );
              continue;
            }
          }
        } else if (currentItem.type === 'book' && currentItem.olWorkKey?.trim()) {
          await waitOneSecond(lastNetworkAtRef);
          const freshBook = await fetchEntryDetails(
            'book',
            `ol-${currentItem.olWorkKey.trim()}`,
            currentItem.title,
            undefined,
            currentItem.releaseYear,
            {
              olWorkKey: currentItem.olWorkKey.trim(),
              author: currentItem.authors?.[0] ?? currentItem.creator,
              bypassCache: true,
            }
          );
          if (freshBook) {
            const nextPosterUrl =
              normalizePosterUrl(freshBook.posterUrl) ?? currentItem.posterUrl;
            const patch = {
              metaTitle: freshBook.metaTitle ?? freshBook.title ?? currentItem.metaTitle,
              posterUrl: nextPosterUrl,
              coverId: freshBook.coverId ?? currentItem.coverId,
              coverEditionKey: freshBook.coverEditionKey ?? currentItem.coverEditionKey,
              isbn: freshBook.isbn ?? currentItem.isbn,
              pageCount: currentItem.pageCount ?? freshBook.pageCount,
            };
            if (target.kind === 'entry') {
              await updateEntryFields(currentItem.id, patch);
            } else {
              await updateWishlistItemFields(currentItem.id, patch);
            }
            updatedItem = { ...currentItem, ...patch };
          }
        }
      } catch (err) {
        if (err instanceof ProviderLimitError || err instanceof ProviderAuthError) {
          stoppedReason = err.message;
          break;
        }
        // Keep existing data intact and still attempt caching existing URL below
      }

      const cacheRes = await cacheItemPoster(updatedItem, target.kind, {
        force: true,
        imageVisibility,
      });

      if (cacheRes.status === 'cached' || cacheRes.status === 'already_cached') {
        fixedCount += 1;
        setRows((prev) =>
          prev.map((row) =>
            row.key === target.key
              ? { ...row, status: 'cached_ok', reason: 'Cached OK' }
              : row
          )
        );
      } else if (cacheRes.status === 'no_url') {
        const isOmdb = updatedItem.type !== 'book' && Boolean(updatedItem.imdbId?.trim());
        setRows((prev) =>
          prev.map((row) =>
            row.key === target.key
              ? {
                  ...row,
                  status: isOmdb ? 'no_poster_omdb' : 'link_missing',
                  reason: isOmdb ? 'No poster at OMDb (N/A)' : 'Link missing',
                }
              : row
          )
        );
      } else {
        setRows((prev) =>
          prev.map((row) =>
            row.key === target.key
              ? {
                  ...row,
                  status: 'link_failed',
                  reason: cacheRes.reason ?? formatPosterFetchErrorReason(cacheRes.error),
                }
              : row
          )
        );
      }
    }

    setProgress(null);
    setRetrying(false);
    if (stoppedReason) {
      setRetryNote(stoppedReason);
    } else if (fixedCount > 0) {
      setRetryNote(`Fixed ${fixedCount} ${fixedCount === 1 ? 'poster' : 'posters'}.`);
    } else {
      setRetryNote('No additional posters could be cached.');
    }
  }, [imageVisibility, retrying, rows, scanning]);

  const counts = useMemo(() => {
    let ok = 0;
    let noPosterOmdb = 0;
    let linkFailed = 0;
    let linkMissing = 0;
    let notLinked = 0;

    for (const row of rows) {
      if (row.status === 'cached_ok') ok += 1;
      else if (row.status === 'no_poster_omdb') noPosterOmdb += 1;
      else if (row.status === 'link_failed') linkFailed += 1;
      else if (row.status === 'link_missing') linkMissing += 1;
      else notLinked += 1;
    }

    const parts: string[] = [`${ok} ok`];
    if (noPosterOmdb > 0) parts.push(`${noPosterOmdb} no poster at OMDb`);
    if (linkFailed > 0) parts.push(`${linkFailed} link failed`);
    if (linkMissing > 0) parts.push(`${linkMissing} link missing`);
    if (notLinked > 0) parts.push(`${notLinked} not linked`);

    return {
      ok,
      noPosterOmdb,
      linkFailed,
      linkMissing,
      notLinked,
      summary: parts.join(', '),
    };
  }, [rows]);

  const retryableCount = useMemo(
    () =>
      rows.filter(
        (row) =>
          !row.isSample &&
          !row.visibilityOff &&
          (row.status === 'link_failed' ||
            row.status === 'link_missing' ||
            row.status === 'no_poster_omdb') &&
          Boolean(row.imdbId?.trim() || row.olWorkKey?.trim())
      ).length,
    [rows]
  );

  const visibleRows = useMemo(
    () => (showCachedOk ? rows : rows.filter((row) => row.status !== 'cached_ok')),
    [rows, showCachedOk]
  );

  const handleRowTap = (row: PosterCheckRow) => {
    if (row.kind === 'entry') {
      onOpenEntry(row.id);
    } else {
      onOpenWishlist(row.id);
    }
  };

  return (
    <div
      className="animate-slide-in-right fixed inset-0 left-1/2 z-50 flex h-dvh w-full -translate-x-1/2 flex-col bg-canvas text-ink dark:bg-canvas-dark dark:text-ink-dark"
      style={{ maxWidth: `${CONFIG.MAX_APP_WIDTH_PX}px` }}
      role="dialog"
      aria-modal="true"
      aria-label="Poster check"
    >
      <header className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-2 border-b border-hairline/70 bg-canvas/95 px-2 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] pb-2.5 backdrop-blur-md dark:border-hairline-dark/70 dark:bg-canvas-dark/95">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-muted active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:text-ink-dark dark:hover:bg-surface-muted-dark dark:focus-visible:outline-accent-dark"
          >
            <ArrowLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          </button>
          <h1 className="truncate font-display text-[22px] font-bold leading-none tracking-tight text-ink dark:text-ink-dark">
            Poster check
          </h1>
        </div>

        <button
          type="button"
          disabled={scanning || retrying}
          onClick={() => void runScan()}
          aria-label="Rescan posters"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink disabled:opacity-45 dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
        >
          <RefreshCw className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`} aria-hidden="true" />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto overscroll-y-contain px-4 pt-4 pb-[calc(env(safe-area-inset-bottom,0px)+2rem)]">
        <div className="flex flex-col gap-4">
          {/* Single OMDb key / daily limit banner */}
          {omdbStatus.kind !== 'ok' && omdbStatus.message && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-start gap-2.5 rounded-2xl border border-[#E2C2BE] bg-[#F6ECE9] px-3.5 py-3 text-[13px] font-medium leading-[1.4] text-[#8E3830] dark:border-[#5C3A36] dark:bg-[#332321] dark:text-[#EDABA5]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              <p className="min-w-0 flex-1">{omdbStatus.message}</p>
            </div>
          )}

          {/* Summary card */}
          <div className="flex flex-col gap-3 rounded-[20px] bg-surface p-4 shadow-[0_1px_4px_rgba(31,29,26,0.04)] dark:bg-surface-dark">
            <div className="flex flex-col gap-1">
              <p className="text-[12px] font-semibold uppercase tracking-[0.04em] text-ink-muted dark:text-ink-muted-dark">
                Summary
              </p>
              <p className="text-[15px] font-semibold leading-[1.4] text-ink tabular-nums dark:text-ink-dark">
                {rows.length === 0 && scanning ? 'Checking library…' : counts.summary}
              </p>
            </div>

            {progress && progress.total > 0 && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2 text-[12px] tabular-nums text-ink-muted dark:text-ink-muted-dark">
                  <span className="min-w-0 truncate">{progress.label}</span>
                  <span className="shrink-0">
                    {progress.done} / {progress.total}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted dark:bg-surface-muted-dark">
                  <div
                    className="h-full rounded-full bg-accent transition-all duration-200 dark:bg-accent-dark"
                    style={{
                      width: `${Math.round((progress.done / progress.total) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={scanning || retrying || retryableCount === 0}
                onClick={() => void handleRetryFailed()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[14px] font-semibold text-white transition-colors hover:bg-accent/90 active:scale-[0.98] disabled:opacity-45 dark:bg-accent-dark dark:text-[#121C1A]"
              >
                {retrying ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {retrying ? 'Retrying…' : `Retry failed ones${retryableCount > 0 ? ` (${retryableCount})` : ''}`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowCachedOk((prev) => !prev)}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-hairline bg-canvas px-3.5 text-[13px] font-medium text-ink transition-colors hover:bg-surface-muted dark:border-hairline-dark dark:bg-canvas-dark dark:text-ink-dark dark:hover:bg-surface-muted-dark"
              >
                {showCachedOk ? 'Problems only' : `Show OK (${counts.ok})`}
              </button>
            </div>

            {retryNote && (
              <p className="text-[12.5px] leading-[1.4] text-ink-muted dark:text-ink-muted-dark">
                {retryNote}
              </p>
            )}
          </div>

          {/* Results list */}
          {!scanning && visibleRows.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-[20px] bg-surface px-5 py-8 text-center shadow-[0_1px_4px_rgba(31,29,26,0.04)] dark:bg-surface-dark">
              <CheckCircle2
                className="h-7 w-7 text-accent dark:text-accent-dark"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <p className="text-[15px] font-semibold text-ink dark:text-ink-dark">
                {rows.length === 0 ? 'No items in your library yet' : 'Every poster looks good'}
              </p>
              <p className="text-[13px] text-ink-muted dark:text-ink-muted-dark">
                {showCachedOk
                  ? 'Add entries or wishlist items to check their posters here.'
                  : 'No missing or failed posters were found.'}
              </p>
            </div>
          ) : (
            <div className="flex flex-col divide-y divide-hairline overflow-hidden rounded-[20px] bg-surface shadow-[0_1px_4px_rgba(31,29,26,0.04)] dark:divide-hairline-dark dark:bg-surface-dark">
              {visibleRows.map((row) => {
                const isOk = row.status === 'cached_ok';
                const isFailed = row.status === 'link_failed';
                return (
                  <button
                    key={row.key}
                    type="button"
                    onClick={() => handleRowTap(row)}
                    className="flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-muted/55 active:bg-surface-muted dark:hover:bg-surface-muted-dark/55"
                  >
                    {isOk ? (
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-accent dark:text-accent-dark"
                        aria-hidden="true"
                      />
                    ) : isFailed ? (
                      <ImageOff
                        className="h-4 w-4 shrink-0 text-[#B13D33] dark:text-[#E68A82]"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertCircle
                        className="h-4 w-4 shrink-0 text-[#9A6B16] dark:text-[#D9AE5A]"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14.5px] font-semibold text-ink dark:text-ink-dark">
                        {row.title}
                      </p>
                      <p className="text-[12px] leading-[1.4] text-ink-muted dark:text-ink-muted-dark">
                        {getTypeLabel(row.type)}
                        {row.kind === 'wishlist' ? ' · Wishlist' : ''} · {row.reason}
                      </p>
                    </div>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-ink-muted/65 dark:text-ink-muted-dark/55"
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
