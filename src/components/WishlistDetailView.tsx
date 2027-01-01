import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  Clapperboard,
  ExternalLink,
  Link2,
  MoreVertical,
  Pencil,
  RefreshCw,
  Star,
  Trash2,
  Tv,
  Unlink,
  X,
} from 'lucide-react';
import { CONFIG, getPriorityConfig } from '../config';
import type { Entry, EntryType, WishlistItem } from '../types';
import { getPlaceholderPalette } from '../utils/color';
import { formatLongDate } from '../utils/date';
import {
  formatImdbRatingText,
  formatOpenLibraryRatingText,
  formatRuntime,
  formatYearDisplay,
  getHighResOmdbPosterUrl,
  normalizePosterUrl,
} from '../utils/format';
import { hasAnyLinkedData, isSampleItem, shouldHideItemArtwork } from '../utils/linkState';
import { isWishlistItemLinked } from '../utils/match';
import { getWishlistPosterCacheKey, useCachedPosterUrl } from '../utils/posterCache';
import { getTypeLabel } from '../utils/summary';
import { BookCover } from './BookCover';
import { BottomSheet } from './BottomSheet';
import { ConfirmDialog } from './ConfirmDialog';
import {
  ChipList,
  DetailSkeleton,
  ExpandableText,
  IMDB_LOGO_URL,
  InfoRow,
  openExternalUrl,
} from './EntryDetailSheet';

interface WishlistDetailViewProps {
  item: WishlistItem;
  matchedEntry?: Entry | null;
  isDark: boolean;
  hideImage?: boolean;
  isOnline: boolean;
  onClose: () => void;
  onRecordIt: (item: WishlistItem) => void;
  onViewRecordedEntry: (entryId: string) => void;
  onEdit: (item: WishlistItem, focusPicker?: boolean) => void;
  onChangeLinkedTitle?: (item: WishlistItem) => void;
  onUnlink?: (item: WishlistItem) => void;
  onDelete: (id: string) => void;
  onRefreshDetails: (item: WishlistItem, manual: boolean) => Promise<boolean>;
  registerCloseGuard?: (guard: () => void) => void;
  zIndexClass?: string;
}

const CLOSE_ANIMATION_MS = 240;

function isMissingWishlistDetails(item: WishlistItem): boolean {
  if (isSampleItem(item) || item.linkState === 'unresolved') return false;
  if (!isWishlistItemLinked(item)) return false;
  if (item.type === 'book') {
    return (
      !item.description ||
      !item.pageCount ||
      !item.publisher ||
      !item.subjects?.length ||
      !item.olRating
    );
  }
  return (
    !item.plot ||
    !item.runtimeMinutes ||
    !item.genres?.length ||
    !item.actors?.length ||
    !item.imdbRating
  );
}

function renderTypeIcon(type: EntryType, color: string) {
  const props = {
    className: 'h-10 w-10',
    strokeWidth: 1.75,
    style: { color },
    'aria-hidden': true as const,
  };
  if (type === 'tv') return <Tv {...props} />;
  if (type === 'book') return <BookOpen {...props} />;
  return <Clapperboard {...props} />;
}

export function WishlistDetailView({
  item,
  matchedEntry = null,
  isDark,
  hideImage = false,
  isOnline,
  onClose,
  onRecordIt,
  onViewRecordedEntry,
  onEdit,
  onChangeLinkedTitle,
  onUnlink,
  onDelete,
  onRefreshDetails,
  registerCloseGuard,
  zIndexClass = 'z-40',
}: WishlistDetailViewProps) {
  const sample = isSampleItem(item);
  const linked = isWishlistItemLinked(item);
  const effectiveHideImage = shouldHideItemArtwork(item, hideImage);
  const priority = getPriorityConfig(item.priority);
  const priorityColor = isDark ? priority.darkColor : priority.color;

  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [unlinkConfirmOpen, setUnlinkConfirmOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchFailed, setFetchFailed] = useState(false);
  const [closing, setClosing] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const heroMediaRef = useRef<HTMLDivElement>(null);
  const lazyAttemptedRef = useRef<Set<string>>(new Set());
  const closeTimerRef = useRef<number | null>(null);
  const closingRef = useRef(false);

  const [containerWidth, setContainerWidth] = useState(() => {
    if (typeof window === 'undefined') return 390;
    return Math.min(window.innerWidth, CONFIG.MAX_APP_WIDTH_PX);
  });

  // Poster candidate resolution for movie / TV hero
  const originalPosterUrl = useMemo(() => normalizePosterUrl(item.posterUrl), [item.posterUrl]);
  const highResPosterUrl = useMemo(() => getHighResOmdbPosterUrl(item.posterUrl), [item.posterUrl]);
  const candidateUrls = useMemo(() => {
    const urls: string[] = [];
    if (highResPosterUrl) urls.push(highResPosterUrl);
    if (originalPosterUrl && originalPosterUrl !== highResPosterUrl) {
      urls.push(originalPosterUrl);
    }
    return urls;
  }, [highResPosterUrl, originalPosterUrl]);
  const [candidateIndex, setCandidateIndex] = useState(0);
  const [posterLoaded, setPosterLoaded] = useState(false);

  const fallbackHeroPosterUrl = effectiveHideImage ? undefined : candidateUrls[candidateIndex];
  const cachedHeroPosterUrl = useCachedPosterUrl(
    getWishlistPosterCacheKey(item.id),
    fallbackHeroPosterUrl,
    effectiveHideImage || !linked || item.type === 'book'
  );

  useEffect(() => {
    setCandidateIndex(0);
    setPosterLoaded(false);
  }, [item.id, item.posterUrl]);

  useEffect(() => {
    setMenuOpen(false);
    setConfirmOpen(false);
    setUnlinkConfirmOpen(false);
    setFetchFailed(false);
  }, [item.id]);

  // Measure container width for hero height
  useEffect(() => {
    const el = pageRef.current;
    if (!el) return;
    const updateWidth = () => {
      if (el.clientWidth > 0) setContainerWidth(el.clientWidth);
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateWidth);
      return () => window.removeEventListener('resize', updateWidth);
    }
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [linked, item.type]);

  // Edge-to-edge status bar for full-screen media hero
  const isHeroLayout = linked && item.type !== 'book';
  useEffect(() => {
    if (!isHeroLayout || !Capacitor.isNativePlatform()) return;
    void StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
    void StatusBar.setBackgroundColor({ color: '#00000000' }).catch(() => {});
    void StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light }).catch(() => {});
    return () => {
      void StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
      void StatusBar.setBackgroundColor({
        color: isDark ? CONFIG.BACKGROUND_DARK : CONFIG.BACKGROUND_LIGHT,
      }).catch(() => {});
      void StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light }).catch(() => {});
    };
  }, [isHeroLayout, isDark]);

  // Close menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [menuOpen]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const requestClose = useCallback(() => {
    if (!isHeroLayout && linked) {
      onClose();
      return;
    }
    if (closingRef.current) return;
    closingRef.current = true;
    setMenuOpen(false);
    setConfirmOpen(false);
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      onClose();
    }, CLOSE_ANIMATION_MS);
  }, [isHeroLayout, linked, onClose]);

  useEffect(() => {
    if (!registerCloseGuard) return;
    registerCloseGuard(() => {
      if (unlinkConfirmOpen) {
        setUnlinkConfirmOpen(false);
        return;
      }
      if (confirmOpen) {
        setConfirmOpen(false);
        return;
      }
      if (menuOpen) {
        setMenuOpen(false);
        return;
      }
      requestClose();
    });
  }, [registerCloseGuard, unlinkConfirmOpen, confirmOpen, menuOpen, requestClose]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (unlinkConfirmOpen) {
        setUnlinkConfirmOpen(false);
        return;
      }
      if (confirmOpen) {
        setConfirmOpen(false);
        return;
      }
      if (menuOpen) {
        setMenuOpen(false);
        return;
      }
      requestClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [unlinkConfirmOpen, confirmOpen, menuOpen, requestClose]);

  // Lazily fetch missing details once (cache-first) for linked items
  useEffect(() => {
    if (!linked) return;
    if (lazyAttemptedRef.current.has(item.id)) return;
    if (!isMissingWishlistDetails(item)) return;
    if (!isOnline && !item.imdbId && !item.olWorkKey) return;

    lazyAttemptedRef.current.add(item.id);
    setRefreshing(true);
    setFetchFailed(false);
    void onRefreshDetails(item, false)
      .then((ok) => {
        if (!ok && isOnline) setFetchFailed(true);
      })
      .finally(() => setRefreshing(false));
  }, [item, linked, isOnline, onRefreshDetails]);

  const handleManualRefresh = async () => {
    if (!linked || refreshing) return;
    setMenuOpen(false);
    setRefreshing(true);
    setFetchFailed(false);
    try {
      const ok = await onRefreshDetails(item, true);
      if (!ok) setFetchFailed(true);
    } finally {
      setRefreshing(false);
    }
  };

  // Parallax on hero scroll
  const heroBaseHeight = Math.round(containerWidth * CONFIG.HERO_HEIGHT_RATIO);
  const heroHeightCss = `calc(${heroBaseHeight}px + env(safe-area-inset-top, 0px))`;
  const contentOverlapCss = `calc((${heroBaseHeight}px + env(safe-area-inset-top, 0px)) * -${CONFIG.HERO_OVERLAP_RATIO})`;

  useEffect(() => {
    if (!isHeroLayout) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    let rafId: number | null = null;
    const applyParallax = () => {
      rafId = null;
      const heroMedia = heroMediaRef.current;
      if (!heroMedia) return;
      const y = Math.max(0, scroller.scrollTop);
      const offset = y * CONFIG.HERO_PARALLAX_STRENGTH;
      const progress = Math.min(1, y / Math.max(heroBaseHeight, 1));
      heroMedia.style.transform = `translate3d(0, ${offset}px, 0)`;
      heroMedia.style.opacity = String(1 - progress * 0.48);
    };
    const onScroll = () => {
      if (rafId === null) rafId = window.requestAnimationFrame(applyParallax);
    };
    applyParallax();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [isHeroLayout, heroBaseHeight]);

  const renderWishlistMetaRows = () => (
    <div className="flex flex-col divide-y divide-hairline border-y border-hairline dark:divide-hairline-dark dark:border-hairline-dark">
      <div className="flex items-center justify-between gap-4 py-3 text-[14px]">
        <span className="shrink-0 text-ink-muted dark:text-ink-muted-dark">Priority</span>
        <span
          className="inline-flex items-center gap-2 font-semibold"
          style={{ color: priorityColor }}
        >
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: priorityColor }}
          />
          {priority.label}
        </span>
      </div>
      {item.recordedAt && (
        <div className="flex items-center justify-between gap-4 py-3 text-[14px]">
          <span className="shrink-0 text-ink-muted dark:text-ink-muted-dark">Added on</span>
          <span className="text-right font-medium tabular-nums text-ink dark:text-ink-dark">
            {formatLongDate(item.recordedAt)}
          </span>
        </div>
      )}
      {matchedEntry && (
        <button
          type="button"
          onClick={() => onViewRecordedEntry(matchedEntry.id)}
          className="flex min-h-[48px] w-full items-center justify-between gap-3 py-3 text-left text-[14px] transition-colors hover:bg-surface-muted/40 active:bg-surface-muted/70 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent dark:hover:bg-surface-muted-dark/35 dark:active:bg-surface-muted-dark/60 dark:focus-visible:outline-accent-dark"
        >
          <span className="inline-flex shrink-0 items-center gap-1.5 text-ink-muted dark:text-ink-muted-dark">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-accent dark:text-accent-dark"
              strokeWidth={2}
              aria-hidden="true"
            />
            <span>On your shelf</span>
          </span>
          <span className="inline-flex min-w-0 items-center justify-end gap-1 font-medium text-ink dark:text-ink-dark">
            <span className="truncate tabular-nums">
              {matchedEntry.type === 'book' ? 'Read on' : 'Watched on'}{' '}
              {formatLongDate(matchedEntry.consumedAt)} · {matchedEntry.rating}{' '}
              {matchedEntry.rating === 1 ? 'star' : 'stars'}
            </span>
            <ChevronRight
              className="h-4 w-4 shrink-0 text-ink-muted dark:text-ink-muted-dark"
              aria-hidden="true"
            />
          </span>
        </button>
      )}
    </div>
  );

  const renderRecordButton = () => (
    <button
      type="button"
      onClick={() => onRecordIt(item)}
      className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#2F6E4E] px-4 text-[15px] font-semibold text-white shadow-[0_3px_12px_rgba(47,110,78,0.24)] transition-colors hover:bg-[#275C41] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2F6E4E] dark:bg-[#3A845E] dark:hover:bg-[#44966D] dark:shadow-[0_3px_12px_rgba(0,0,0,0.35)] dark:focus-visible:outline-[#5EB588]"
    >
      <Check className="h-[18px] w-[18px]" strokeWidth={2.5} aria-hidden="true" />
      <span>Record it</span>
    </button>
  );

  const renderUnverifiedBanner = () => {
    if (item.linkState !== 'unresolved' || !onChangeLinkedTitle) return null;
    return (
      <div
        role="status"
        className="flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-surface-muted/55 px-3.5 py-2.5 text-[13px] dark:border-hairline-dark dark:bg-surface-muted-dark/55"
      >
        <span className="min-w-0 flex-1 text-ink-muted dark:text-ink-muted-dark">
          Details not verified
        </span>
        <button
          type="button"
          onClick={() => onChangeLinkedTitle(item)}
          className="shrink-0 rounded-xl bg-accent/12 px-3 py-1.5 text-[12px] font-semibold text-accent transition-colors hover:bg-accent/20 dark:bg-accent-dark/15 dark:text-accent-dark"
        >
          Link to the right title
        </button>
      </div>
    );
  };

  const renderMenuItems = () => (
    <div
      role="menu"
      className="absolute top-12 right-0 z-30 min-w-[184px] overflow-hidden rounded-2xl border border-hairline bg-surface py-1 shadow-[0_12px_32px_rgba(31,29,26,0.2)] dark:border-hairline-dark dark:bg-surface-dark dark:shadow-[0_14px_34px_rgba(0,0,0,0.65)]"
    >
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setMenuOpen(false);
          onEdit(item, false);
        }}
        className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-[14px] font-medium text-ink transition-colors hover:bg-surface-muted dark:text-ink-dark dark:hover:bg-surface-muted-dark"
      >
        <Pencil className="h-4 w-4 shrink-0 text-accent dark:text-accent-dark" aria-hidden="true" />
        <span>Edit</span>
      </button>
      {onChangeLinkedTitle && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setMenuOpen(false);
            onChangeLinkedTitle(item);
          }}
          className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-[14px] font-medium text-ink transition-colors hover:bg-surface-muted dark:text-ink-dark dark:hover:bg-surface-muted-dark"
        >
          <Link2 className="h-4 w-4 shrink-0 text-accent dark:text-accent-dark" aria-hidden="true" />
          <span>Change linked title</span>
        </button>
      )}
      {onUnlink && hasAnyLinkedData(item) && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setMenuOpen(false);
            setUnlinkConfirmOpen(true);
          }}
          className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-[14px] font-medium text-ink transition-colors hover:bg-surface-muted dark:text-ink-dark dark:hover:bg-surface-muted-dark"
        >
          <Unlink className="h-4 w-4 shrink-0 text-accent dark:text-accent-dark" aria-hidden="true" />
          <span>Unlink</span>
        </button>
      )}
      {linked && !sample && (
        <button
          type="button"
          role="menuitem"
          disabled={refreshing}
          onClick={() => void handleManualRefresh()}
          className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-[14px] font-medium text-ink transition-colors hover:bg-surface-muted disabled:opacity-50 dark:text-ink-dark dark:hover:bg-surface-muted-dark"
        >
          <RefreshCw
            className={`h-4 w-4 shrink-0 text-accent dark:text-accent-dark ${
              refreshing ? 'animate-spin' : ''
            }`}
            aria-hidden="true"
          />
          <span>Refresh details</span>
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setMenuOpen(false);
          setConfirmOpen(true);
        }}
        className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-[14px] font-medium text-[#A63D34] transition-colors hover:bg-[#F7EAE8] dark:text-[#E68A82] dark:hover:bg-[#3A2725]"
      >
        <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Delete</span>
      </button>
    </div>
  );

  const confirmDialog = (
    <>
      <ConfirmDialog
        open={confirmOpen}
        title="Remove from wishlist?"
        description={`Remove "${item.title}" from your wishlist? This cannot be undone.`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          onDelete(item.id);
        }}
      />
      <ConfirmDialog
        open={unlinkConfirmOpen}
        title="Unlink title details?"
        description={`Remove fetched details and cover art from "${item.title}"? Your priority and added date will be kept.`}
        confirmLabel="Unlink"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setUnlinkConfirmOpen(false)}
        onConfirm={() => {
          setUnlinkConfirmOpen(false);
          onUnlink?.(item);
        }}
      />
    </>
  );

  // 1) Unlinked manual wishlist item — clean simple page with "Link to a title"
  if (!linked) {
    const palette = getPlaceholderPalette(item.title);
    const blockBg = isDark ? palette.darkBg : palette.lightBg;
    const iconColor = isDark ? palette.darkText : palette.lightText;

    return (
      <>
        <div className={`pointer-events-none fixed inset-0 ${zIndexClass} flex justify-center`}>
          <div
            ref={pageRef}
            role="dialog"
            aria-modal="true"
            aria-label={`${item.title} wishlist details`}
            className={`pointer-events-auto flex h-full w-full flex-col bg-canvas text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_18px_48px_rgba(0,0,0,0.22)] dark:bg-canvas-dark dark:text-ink-dark max-[520px]:shadow-none ${
              closing ? 'animate-detail-slide-down' : 'animate-detail-slide-up'
            }`}
            style={{ maxWidth: `${CONFIG.MAX_APP_WIDTH_PX}px` }}
          >
            <header className="flex shrink-0 items-center justify-between border-b border-hairline px-3 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] pb-2 dark:border-hairline-dark">
              <button
                type="button"
                onClick={requestClose}
                aria-label="Back"
                className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              </button>

              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  aria-label="Wishlist options"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((prev) => !prev)}
                  className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
                >
                  <MoreVertical className="h-5 w-5" aria-hidden="true" />
                </button>
                {menuOpen && renderMenuItems()}
              </div>
            </header>

            <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-5 pt-8 pb-[calc(env(safe-area-inset-bottom,0px)+2rem)]">
              <div className="flex flex-col items-start gap-4">
                <div
                  className="flex h-24 w-20 items-center justify-center rounded-2xl shadow-[0_6px_18px_rgba(31,29,26,0.08)] dark:shadow-[0_6px_20px_rgba(0,0,0,0.4)]"
                  style={{ backgroundColor: blockBg }}
                >
                  {renderTypeIcon(item.type, iconColor)}
                </div>

                <div className="flex flex-col gap-1.5">
                  <p className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark">
                    {getTypeLabel(item.type)}
                  </p>
                  <h1 className="font-display text-[30px] font-bold leading-[1.12] tracking-tight text-ink break-words dark:text-ink-dark">
                    {item.title}
                  </h1>
                </div>
              </div>

              {renderUnverifiedBanner()}

              {(item.description || item.plot) && (
                <ExpandableText text={(item.description ?? item.plot) as string} />
              )}

              {renderWishlistMetaRows()}

              <div className="flex flex-col gap-3">
                {renderRecordButton()}

                {item.linkState !== 'unresolved' && (
                  <button
                    type="button"
                    onClick={() => onEdit(item, true)}
                    className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl border border-hairline bg-surface px-4 text-[15px] font-semibold text-ink transition-colors hover:bg-surface-muted active:scale-[0.98] dark:border-hairline-dark dark:bg-surface-dark dark:text-ink-dark dark:hover:bg-surface-muted-dark"
                  >
                    <Link2 className="h-4 w-4 text-accent dark:text-accent-dark" aria-hidden="true" />
                    <span>Link to a title</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
        {confirmDialog}
      </>
    );
  }

  // 2) Linked Book — reuse EntryDetailSheet bottom-sheet layout
  if (item.type === 'book') {
    const authorsText =
      item.authors && item.authors.length > 0 ? item.authors.join(', ') : item.creator;
    const olRatingText = formatOpenLibraryRatingText(item.olRating, item.olRatingCount);
    const headerYear = formatYearDisplay(item.releaseYear);
    const headerLabel = headerYear ? `${getTypeLabel(item.type)} · ${headerYear}` : getTypeLabel(item.type);
    const hasMoreInfo =
      Boolean(authorsText) ||
      Boolean(item.publisher) ||
      Boolean(item.releaseYear) ||
      Boolean(item.subjects?.length) ||
      Boolean(item.pageCount) ||
      Boolean(item.isbn) ||
      Boolean(olRatingText);

    const sheetHeader = (
      <div className="flex items-center justify-between px-3 pb-2">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div ref={menuRef} className="relative">
          <button
            type="button"
            aria-label="Wishlist options"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark dark:hover:text-ink-dark"
          >
            <MoreVertical className="h-5 w-5" aria-hidden="true" />
          </button>
          {menuOpen && renderMenuItems()}
        </div>
      </div>
    );

    return (
      <>
        <BottomSheet
          open
          onClose={onClose}
          title={`${item.title} details`}
          fullHeight
          header={sheetHeader}
          zIndexClass={zIndexClass}
        >
          <div className="flex flex-col gap-5 pb-4">
            {/* Header row */}
            <div className="flex items-start gap-4">
              <div className="w-[112px] shrink-0 overflow-hidden rounded-[16px] shadow-[0_6px_18px_rgba(31,29,26,0.12)] dark:shadow-[0_6px_20px_rgba(0,0,0,0.45)]">
                <BookCover
                  title={item.title}
                  coverId={item.coverId}
                  coverEditionKey={item.coverEditionKey}
                  isbn={item.isbn}
                  posterUrl={item.posterUrl}
                  cacheKey={getWishlistPosterCacheKey(item.id)}
                  creator={item.creator}
                  releaseYear={item.releaseYear}
                  isDark={isDark}
                  size="sm"
                  hideImage={effectiveHideImage}
                  hidePlaceholderText={!effectiveHideImage}
                />
              </div>

              <div className="flex min-w-0 flex-1 flex-col gap-1.5 pt-0.5">
                <p className="text-[12px] font-medium text-ink-muted dark:text-ink-muted-dark">
                  {headerLabel}
                </p>
                <h2 className="font-display text-[22px] font-semibold leading-[1.16] tracking-tight text-ink line-clamp-3 break-words dark:text-ink-dark">
                  {item.title}
                </h2>
                {authorsText && (
                  <p className="text-[13px] font-medium text-ink-muted break-words dark:text-ink-muted-dark">
                    {authorsText}
                  </p>
                )}
                {item.pageCount && item.pageCount > 0 && (
                  <p className="text-[13px] tabular-nums text-ink-muted dark:text-ink-muted-dark">
                    {item.pageCount} pages
                  </p>
                )}
              </div>
            </div>

            {renderRecordButton()}

            {renderUnverifiedBanner()}

            {refreshing && <DetailSkeleton />}

            {!refreshing && fetchFailed && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-surface-muted/45 px-3.5 py-2.5 text-[13px] dark:border-hairline-dark dark:bg-surface-muted-dark/45">
                <span className="min-w-0 flex-1 text-ink-muted dark:text-ink-muted-dark">
                  Could not load extra details right now. Showing what is saved.
                </span>
                <button
                  type="button"
                  onClick={() => void handleManualRefresh()}
                  className="shrink-0 rounded-xl bg-accent/12 px-3 py-1.5 text-[12px] font-semibold text-accent transition-colors hover:bg-accent/20 dark:bg-accent-dark/15 dark:text-accent-dark"
                >
                  Retry
                </button>
              </div>
            )}

            {item.description && <ExpandableText text={item.description} />}

            {renderWishlistMetaRows()}

            {hasMoreInfo && (
              <div className="flex flex-col gap-1.5">
                <h3 className="text-[13px] font-semibold text-ink-muted dark:text-ink-muted-dark">
                  More info
                </h3>
                <div className="flex flex-col divide-y divide-hairline/75 rounded-2xl bg-surface-muted/45 px-3.5 py-0.5 dark:divide-hairline-dark/75 dark:bg-surface-muted-dark/45">
                  {authorsText && <InfoRow label="Author(s)">{authorsText}</InfoRow>}
                  {item.publisher && <InfoRow label="Publisher">{item.publisher}</InfoRow>}
                  {item.releaseYear && (
                    <InfoRow label="First published">{item.releaseYear}</InfoRow>
                  )}
                  {item.subjects && item.subjects.length > 0 && (
                    <InfoRow label="Subjects">
                      <ChipList items={item.subjects.slice(0, 5)} />
                    </InfoRow>
                  )}
                  {item.pageCount && item.pageCount > 0 && (
                    <InfoRow label="Pages">
                      <span className="tabular-nums">{item.pageCount}</span>
                    </InfoRow>
                  )}
                  {item.isbn && (
                    <InfoRow label="ISBN">
                      <span className="tabular-nums">{item.isbn}</span>
                    </InfoRow>
                  )}
                  {olRatingText && (
                    <InfoRow label="Open Library rating">
                      <span className="inline-flex items-center justify-end gap-1.5 tabular-nums">
                        <Star
                          className="h-3.5 w-3.5 shrink-0 fill-accent text-accent dark:fill-accent-dark dark:text-accent-dark"
                          aria-hidden="true"
                        />
                        {olRatingText}
                      </span>
                    </InfoRow>
                  )}
                </div>
              </div>
            )}

            {item.olWorkKey && (
              <button
                type="button"
                onClick={() => void openExternalUrl(`https://openlibrary.org/works/${item.olWorkKey}`)}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-hairline bg-surface-muted/50 px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-surface-muted active:scale-[0.98] dark:border-hairline-dark dark:bg-surface-muted-dark/50 dark:text-ink-dark dark:hover:bg-surface-muted-dark"
              >
                <span>View on Open Library</span>
                <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            )}
          </div>
        </BottomSheet>
        {confirmDialog}
      </>
    );
  }

  // 3) Linked Movie / TV Series — full-screen hero layout matching MediaDetailPage
  const activePosterUrl = effectiveHideImage ? undefined : cachedHeroPosterUrl;
  const isBlobPoster = Boolean(activePosterUrl?.startsWith('blob:'));
  const hasPosterCandidate = !effectiveHideImage && Boolean(activePosterUrl);
  const palette = getPlaceholderPalette(item.title);
  const placeholderBg = isDark ? palette.darkBg : palette.lightBg;
  const placeholderText = isDark ? palette.darkText : palette.lightText;
  const firstLetter = item.title.trim().charAt(0).toUpperCase() || '?';

  const handlePosterError = () => {
    setPosterLoaded(false);
    if (isBlobPoster) return;
    if (candidateIndex + 1 < candidateUrls.length) {
      setCandidateIndex((prev) => prev + 1);
    } else {
      setCandidateIndex(candidateUrls.length);
    }
  };

  const metaParts: string[] = [getTypeLabel(item.type)];
  if (item.type === 'tv') {
    const yearDisplay = formatYearDisplay(item.releaseYear);
    if (yearDisplay) metaParts.push(yearDisplay);
    if (item.totalSeasons && item.totalSeasons > 0) {
      metaParts.push(`${item.totalSeasons} ${item.totalSeasons === 1 ? 'season' : 'seasons'}`);
    }
    if (item.runtimeMinutes && item.runtimeMinutes > 0) {
      metaParts.push(`${Math.round(item.runtimeMinutes)} min per episode`);
    }
  } else {
    const yearDisplay = formatYearDisplay(item.releaseYear)?.slice(0, 4) ?? item.releaseYear;
    if (yearDisplay) metaParts.push(yearDisplay);
    const runtime = formatRuntime(item.runtimeMinutes);
    if (runtime) metaParts.push(runtime);
  }
  const metaLine = metaParts.filter(Boolean).join(' · ');

  const writersText = item.writers && item.writers.length > 0 ? item.writers.join(', ') : undefined;
  const creatorsText = writersText ?? (item.creator?.trim() || undefined);
  const actorsText = item.actors && item.actors.length > 0 ? item.actors.join(', ') : undefined;
  const imdbRatingText = formatImdbRatingText(item.imdbRating, item.imdbVotes);
  const hasMoreInfo =
    item.type === 'movie'
      ? Boolean(item.director) ||
        Boolean(writersText) ||
        Boolean(actorsText) ||
        Boolean(item.genres?.length) ||
        Boolean(imdbRatingText)
      : Boolean(creatorsText) ||
        Boolean(item.director) ||
        Boolean(actorsText) ||
        Boolean(item.genres?.length) ||
        Boolean(imdbRatingText);

  return (
    <>
      <div className={`pointer-events-none fixed inset-0 ${zIndexClass} flex justify-center`}>
        <div
          ref={pageRef}
          role="dialog"
          aria-modal="true"
          aria-label={`${item.title} details`}
          className={`pointer-events-auto relative h-full w-full overflow-hidden bg-canvas text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_18px_48px_rgba(0,0,0,0.22)] dark:bg-canvas-dark dark:text-ink-dark dark:shadow-[0_0_0_1px_rgba(255,255,255,0.05),0_18px_52px_rgba(0,0,0,0.65)] max-[520px]:shadow-none ${
            closing ? 'animate-detail-slide-down' : 'animate-detail-slide-up'
          }`}
          style={{ maxWidth: `${CONFIG.MAX_APP_WIDTH_PX}px` }}
        >
          {/* Floating top controls pinned over hero */}
          <div
            className="pointer-events-none fixed left-0 right-0 z-20 mx-auto flex items-center justify-between px-4"
            style={{
              top: 'calc(env(safe-area-inset-top, 0px) + 12px)',
              maxWidth: `${CONFIG.MAX_APP_WIDTH_PX}px`,
            }}
          >
            <button
              type="button"
              onClick={requestClose}
              aria-label="Back"
              className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/38 text-white shadow-sm backdrop-blur-md transition-transform duration-150 hover:bg-black/50 active:scale-95"
            >
              <ArrowLeft className="h-5 w-5" strokeWidth={2.1} aria-hidden="true" />
            </button>

            <div ref={menuRef} className="pointer-events-auto relative">
              <button
                type="button"
                aria-label="Wishlist options"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((prev) => !prev)}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/38 text-white shadow-sm backdrop-blur-md transition-transform duration-150 hover:bg-black/50 active:scale-95"
              >
                <MoreVertical className="h-5 w-5" strokeWidth={2.1} aria-hidden="true" />
              </button>
              {menuOpen && renderMenuItems()}
            </div>
          </div>

          {/* Top status-bar scrim */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 right-0 z-10"
            style={{
              height: 'calc(env(safe-area-inset-top, 0px) + 84px)',
              background:
                'linear-gradient(to bottom, rgba(0, 0, 0, 0.58) 0%, rgba(0, 0, 0, 0.28) 54%, rgba(0, 0, 0, 0) 100%)',
            }}
          />

          <div ref={scrollRef} className="h-full w-full overflow-y-auto overscroll-y-contain">
            {/* Hero poster fading into background */}
            <div
              className="relative w-full overflow-hidden bg-canvas dark:bg-canvas-dark"
              style={{ height: heroHeightCss }}
            >
              <div ref={heroMediaRef} className="absolute inset-0 will-change-transform">
                <div
                  className="absolute inset-0 flex items-center justify-center overflow-hidden select-none"
                  style={{
                    background: `linear-gradient(155deg, ${placeholderBg} 0%, ${
                      isDark ? '#1B1A17' : '#E7E3DA'
                    } 100%)`,
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="font-display text-[144px] font-bold leading-none opacity-[0.14]"
                    style={{
                      color: placeholderText,
                      transform: 'translateY(-14%)',
                    }}
                  >
                    {firstLetter}
                  </span>
                </div>

                {hasPosterCandidate && !posterLoaded && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 animate-pulse bg-black/10 dark:bg-white/5"
                  />
                )}

                {hasPosterCandidate && (
                  <img
                    key={activePosterUrl}
                    src={activePosterUrl}
                    alt={`${item.title} poster`}
                    loading="eager"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onLoad={(event) => {
                      const img = event.currentTarget;
                      if (img.naturalWidth <= 1 || img.naturalHeight <= 1) {
                        handlePosterError();
                        return;
                      }
                      setPosterLoaded(true);
                    }}
                    onError={handlePosterError}
                    className={`absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-300 ${
                      posterLoaded ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                )}
              </div>

              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'linear-gradient(to bottom, rgba(var(--page-bg-rgb), 0.08) 0%, rgba(var(--page-bg-rgb), 0.35) 36%, rgba(var(--page-bg-rgb), 0.84) 64%, rgba(var(--page-bg-rgb), 0.97) 82%, var(--page-bg) 100%)',
                }}
              />
            </div>

            {/* Content overlapping faded hero */}
            <div
              className="relative z-[2] flex flex-col gap-5 px-[20px]"
              style={{
                marginTop: contentOverlapCss,
                paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 32px)',
              }}
            >
              <div className="flex flex-col items-start gap-2 text-left">
                <h1 className="font-display text-[30px] font-bold leading-[1.12] tracking-tight text-ink line-clamp-3 break-words dark:text-ink-dark">
                  {item.title}
                </h1>
                {metaLine && (
                  <p className="text-[14px] font-medium leading-[1.45] text-ink-muted break-words dark:text-ink-muted-dark">
                    {metaLine}
                  </p>
                )}
              </div>

              {renderRecordButton()}

              {renderUnverifiedBanner()}

              {refreshing && <DetailSkeleton />}

              {!refreshing && fetchFailed && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-surface-muted/45 px-3.5 py-2.5 text-[13px] dark:border-hairline-dark dark:bg-surface-muted-dark/45">
                  <span className="min-w-0 flex-1 text-ink-muted dark:text-ink-muted-dark">
                    Could not load extra details right now. Showing what is saved.
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleManualRefresh()}
                    className="shrink-0 rounded-xl bg-accent/12 px-3 py-1.5 text-[12px] font-semibold text-accent transition-colors hover:bg-accent/20 dark:bg-accent-dark/15 dark:text-accent-dark"
                  >
                    Retry
                  </button>
                </div>
              )}

              {item.plot && <ExpandableText text={item.plot} />}

              {renderWishlistMetaRows()}

              {hasMoreInfo && (
                <div className="flex flex-col gap-1.5">
                  <h3 className="text-[13px] font-semibold text-ink-muted dark:text-ink-muted-dark">
                    More info
                  </h3>
                  <div className="flex flex-col divide-y divide-hairline/75 rounded-2xl bg-surface-muted/45 px-3.5 py-0.5 dark:divide-hairline-dark/75 dark:bg-surface-muted-dark/45">
                    {item.type === 'movie' ? (
                      <>
                        {item.director && <InfoRow label="Director">{item.director}</InfoRow>}
                        {writersText && <InfoRow label="Writer(s)">{writersText}</InfoRow>}
                      </>
                    ) : (
                      <>
                        {creatorsText && <InfoRow label="Creator(s)">{creatorsText}</InfoRow>}
                        {item.director && <InfoRow label="Director">{item.director}</InfoRow>}
                      </>
                    )}
                    {actorsText && <InfoRow label="Actors">{actorsText}</InfoRow>}
                    {item.genres && item.genres.length > 0 && (
                      <InfoRow label="Genre">
                        <ChipList items={item.genres} />
                      </InfoRow>
                    )}
                    {imdbRatingText && (
                      <InfoRow label="IMDb rating">
                        <span className="inline-flex items-center justify-end gap-1.5 tabular-nums">
                          <Star
                            className="h-3.5 w-3.5 shrink-0 fill-[#D4A017] text-[#D4A017] dark:fill-[#F5C518] dark:text-[#F5C518]"
                            aria-hidden="true"
                          />
                          {imdbRatingText}
                        </span>
                      </InfoRow>
                    )}
                  </div>
                </div>
              )}

              {item.imdbId && (
                <button
                  type="button"
                  onClick={() => void openExternalUrl(`https://www.imdb.com/title/${item.imdbId}/`)}
                  aria-label="View on IMDb"
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-hairline bg-surface-muted/50 px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-surface-muted active:scale-[0.98] dark:border-hairline-dark dark:bg-surface-muted-dark/50 dark:text-ink-dark dark:hover:bg-surface-muted-dark"
                >
                  {IMDB_LOGO_URL ? (
                    <>
                      <img src={IMDB_LOGO_URL} alt="IMDb" className="h-6 w-auto object-contain" />
                      <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </>
                  ) : (
                    <>
                      <span>View on IMDb</span>
                      <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      {confirmDialog}
    </>
  );
}
