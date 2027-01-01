import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import {
  ArrowLeft,
  ExternalLink,
  Link2,
  MoreVertical,
  Pencil,
  RefreshCw,
  RotateCcw,
  Share2,
  Star,
  Trash2,
  Unlink,
} from 'lucide-react';
import { CONFIG } from '../config';
import type { Entry } from '../types';
import {
  hasLinkedMetadata,
  isSampleItem,
  isUnresolvedItem,
  shouldHideItemArtwork,
} from '../utils/linkState';
import { getPlaceholderPalette } from '../utils/color';
import { formatLongDate } from '../utils/date';
import {
  formatImdbRatingText,
  formatRuntime,
  formatSeasonRanges,
  formatYearDisplay,
  getHighResOmdbPosterUrl,
  normalizePosterUrl,
} from '../utils/format';
import { getTypeLabel } from '../utils/summary';
import { ConfirmDialog } from './ConfirmDialog';
import {
  canAutoFetchDetails,
  canFetchDetails,
  ChipList,
  DetailSkeleton,
  ExpandableText,
  IMDB_LOGO_URL,
  InfoRow,
  isMissingRichFields,
  openExternalUrl,
} from './EntryDetailSheet';
import { StarRatingDisplay } from './StarRating';

interface MediaDetailPageProps {
  entry: Entry;
  isDark: boolean;
  onClose: () => void;
  onEdit: (entry: Entry) => void;
  onShareCard?: (entry: Entry) => void;
  onChangeLink?: (entry: Entry) => void;
  onUnlink?: (entry: Entry) => void;
  onDelete: (id: string) => void;
  onRefreshDetails: (entry: Entry, manual: boolean) => Promise<boolean>;
  registerCloseGuard?: (guard: () => void) => void;
  hideImage?: boolean;
  zIndexClass?: string;
}

const CLOSE_ANIMATION_MS = 240;

export function MediaDetailPage({
  entry,
  isDark,
  onClose,
  onEdit,
  onShareCard,
  onChangeLink,
  onUnlink,
  onDelete,
  onRefreshDetails,
  registerCloseGuard,
  hideImage = false,
  zIndexClass = 'z-50',
}: MediaDetailPageProps) {
  const [closing, setClosing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [unlinkConfirmOpen, setUnlinkConfirmOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchFailed, setFetchFailed] = useState(false);

  // Poster resolution state: try _SX900 -> original -> placeholder
  const originalPosterUrl = useMemo(() => normalizePosterUrl(entry.posterUrl), [entry.posterUrl]);
  const highResPosterUrl = useMemo(() => getHighResOmdbPosterUrl(entry.posterUrl), [entry.posterUrl]);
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

  const [containerWidth, setContainerWidth] = useState(() => {
    if (typeof window === 'undefined') return 390;
    return Math.min(window.innerWidth, CONFIG.MAX_APP_WIDTH_PX);
  });

  const pageRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const heroMediaRef = useRef<HTMLDivElement>(null);
  const posterImgRef = useRef<HTMLImageElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const lazyAttemptedRef = useRef<Set<string>>(new Set());
  const closeTimerRef = useRef<number | null>(null);
  const closingRef = useRef(false);

  // Swipe-down gesture state
  const touchStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startTime: number;
    dragY: number;
    lockedAxis: 'y' | 'x' | null;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    startTime: 0,
    dragY: 0,
    lockedAxis: null,
  });

  // Reset poster state when entry or poster URL changes
  useEffect(() => {
    setCandidateIndex(0);
    setPosterLoaded(false);
  }, [entry.id, entry.posterUrl]);

  useEffect(() => {
    setMenuOpen(false);
    setConfirmOpen(false);
    setUnlinkConfirmOpen(false);
    setFetchFailed(false);
  }, [entry.id]);

  // Measure container width so hero height = HERO_HEIGHT_RATIO * width + safe-area-inset-top
  useEffect(() => {
    const el = pageRef.current;
    if (!el) return;

    const updateWidth = () => {
      const width = el.clientWidth;
      if (width > 0) setContainerWidth(width);
    };
    updateWidth();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateWidth);
      return () => window.removeEventListener('resize', updateWidth);
    }

    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Android StatusBar: edge-to-edge overlay while open, restore on close
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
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
  }, [isDark]);

  // Prevent background document scroll while full-screen page is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  // Close overflow menu on outside tap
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

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setMenuOpen(false);
    setConfirmOpen(false);
    setClosing(true);

    if (pageRef.current) {
      pageRef.current.style.transition = '';
      pageRef.current.style.transform = '';
      pageRef.current.style.animation = '';
    }

    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      onClose();
    }, CLOSE_ANIMATION_MS);
  }, [onClose]);

  // Register Android back button guard
  useEffect(() => {
    if (!registerCloseGuard) return;
    registerCloseGuard(() => {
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
  }, [registerCloseGuard, confirmOpen, menuOpen, requestClose]);

  // Close on Escape key on desktop
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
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
  }, [confirmOpen, menuOpen, requestClose]);

  // Lazily fetch missing rich fields once when opening linked entries
  useEffect(() => {
    if (!canAutoFetchDetails(entry)) return;
    if (lazyAttemptedRef.current.has(entry.id)) return;
    if (!isMissingRichFields(entry)) return;

    lazyAttemptedRef.current.add(entry.id);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setFetchFailed(true);
      return;
    }

    setRefreshing(true);
    setFetchFailed(false);
    void onRefreshDetails(entry, false)
      .then((ok) => {
        if (!ok) setFetchFailed(true);
      })
      .finally(() => {
        setRefreshing(false);
      });
  }, [entry, onRefreshDetails]);

  const handleRefresh = async (manual: boolean) => {
    if (!canFetchDetails(entry) || refreshing) return;
    setMenuOpen(false);
    setRefreshing(true);
    setFetchFailed(false);
    try {
      const ok = await onRefreshDetails(entry, manual);
      if (!ok) setFetchFailed(true);
    } finally {
      setRefreshing(false);
    }
  };

  // Hero geometry derived from CONFIG
  const heroBaseHeight = Math.round(containerWidth * CONFIG.HERO_HEIGHT_RATIO);
  const heroHeightCss = `calc(${heroBaseHeight}px + env(safe-area-inset-top, 0px))`;
  const contentOverlapCss = `calc((${heroBaseHeight}px + env(safe-area-inset-top, 0px)) * -${CONFIG.HERO_OVERLAP_RATIO})`;

  // Gentle parallax + fade on scroll (runs via rAF directly on DOM ref)
  useEffect(() => {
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
      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyParallax);
      }
    };

    applyParallax();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [heroBaseHeight]);

  // Swipe-down gesture to close when scrolled to top
  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (confirmOpen || menuOpen || closingRef.current) return;
    const scroller = scrollRef.current;
    if (!scroller || scroller.scrollTop > 2) return;
    const touch = event.touches[0];
    if (!touch) return;

    touchStateRef.current = {
      active: true,
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: performance.now(),
      dragY: 0,
      lockedAxis: null,
    };
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    const state = touchStateRef.current;
    if (!state.active || closingRef.current) return;
    const touch = event.touches[0];
    if (!touch) return;

    const dx = touch.clientX - state.startX;
    const dy = touch.clientY - state.startY;

    if (!state.lockedAxis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx) && dy > 0) {
        const scroller = scrollRef.current;
        if (scroller && scroller.scrollTop > 2) {
          state.active = false;
          return;
        }
        state.lockedAxis = 'y';
      } else {
        state.lockedAxis = 'x';
        state.active = false;
        return;
      }
    }

    if (state.lockedAxis === 'y' && dy > 0) {
      const damped = dy * 0.85;
      state.dragY = damped;
      const page = pageRef.current;
      if (page) {
        page.style.animation = 'none';
        page.style.transition = 'none';
        page.style.transform = `translate3d(0, ${damped}px, 0)`;
      }
    }
  };

  const handleTouchEnd = () => {
    const state = touchStateRef.current;
    if (!state.active) return;
    state.active = false;

    const page = pageRef.current;
    const elapsed = Math.max(1, performance.now() - state.startTime);
    const velocity = state.dragY / elapsed;
    const shouldClose = state.dragY > 96 || (state.dragY > 48 && velocity > 0.55);

    if (state.dragY <= 0) return;

    if (shouldClose) {
      closingRef.current = true;
      setMenuOpen(false);
      setConfirmOpen(false);
      if (page) {
        page.style.animation = 'none';
        page.style.transition = `transform ${CLOSE_ANIMATION_MS}ms cubic-bezier(0.4, 0, 1, 1)`;
        page.style.transform = 'translate3d(0, 100%, 0)';
      }
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        onClose();
      }, CLOSE_ANIMATION_MS);
    } else if (page) {
      page.style.transition = 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)';
      page.style.transform = 'translate3d(0, 0, 0)';
    }
  };

  // Poster display state
  const effectiveHideImage = hideImage || shouldHideItemArtwork(entry);
  const activePosterUrl = effectiveHideImage ? undefined : candidateUrls[candidateIndex];
  const hasPosterCandidate = !effectiveHideImage && Boolean(activePosterUrl);
  const palette = getPlaceholderPalette(entry.title);
  const placeholderBg = isDark ? palette.darkBg : palette.lightBg;
  const placeholderText = isDark ? palette.darkText : palette.lightText;
  const firstLetter = entry.title.trim().charAt(0).toUpperCase() || '?';

  const handlePosterError = () => {
    if (candidateIndex + 1 < candidateUrls.length) {
      setPosterLoaded(false);
      setCandidateIndex((prev) => prev + 1);
    } else {
      setPosterLoaded(false);
      setCandidateIndex(candidateUrls.length);
    }
  };

  // Reveal hero poster immediately when served synchronously from browser cache
  useEffect(() => {
    const img = posterImgRef.current;
    if (!hasPosterCandidate || !activePosterUrl || !img || !img.complete) return;
    if (img.naturalWidth > 1 && img.naturalHeight > 1) {
      setPosterLoaded(true);
    } else if (img.naturalWidth === 0 || img.naturalWidth <= 1 || img.naturalHeight <= 1) {
      handlePosterError();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPosterCandidate, activePosterUrl]);

  // Metadata line (movie vs TV)
  const metaLine = useMemo(() => {
    const parts: string[] = [getTypeLabel(entry.type)];
    if (entry.type === 'tv') {
      const yearDisplay = formatYearDisplay(entry.releaseYear);
      if (yearDisplay) parts.push(yearDisplay);
      if (entry.totalSeasons && entry.totalSeasons > 0) {
        parts.push(`${entry.totalSeasons} ${entry.totalSeasons === 1 ? 'season' : 'seasons'}`);
      }
      if (entry.runtimeMinutes && entry.runtimeMinutes > 0) {
        parts.push(`${Math.round(entry.runtimeMinutes)} min per episode`);
      }
    } else {
      const yearDisplay = formatYearDisplay(entry.releaseYear)?.slice(0, 4) ?? entry.releaseYear;
      if (yearDisplay) parts.push(yearDisplay);
      const runtime = formatRuntime(entry.runtimeMinutes);
      if (runtime) parts.push(runtime);
    }
    return parts.filter(Boolean).join(' · ');
  }, [entry.type, entry.releaseYear, entry.totalSeasons, entry.runtimeMinutes]);

  // TV Seasons watched section
  const renderSeasonsWatchedSection = () => {
    if (entry.type !== 'tv') return null;
    const watched = (entry.watchedSeasons ?? [])
      .filter((n) => Number.isInteger(n) && n > 0)
      .sort((a, b) => a - b);
    const total = entry.totalSeasons ?? (watched.length > 0 ? Math.max(...watched) : 0);

    if (watched.length === 0 && total <= 0) return null;

    const rangeLabel =
      watched.length > 0
        ? total > 0
          ? `${formatSeasonRanges(watched)} of ${total}`
          : formatSeasonRanges(watched)
        : `${total} ${total === 1 ? 'season' : 'seasons'}`;

    const chipCount = Math.max(total, watched.length > 0 ? Math.max(...watched) : 0);

    return (
      <div className="flex flex-col gap-2.5 border-y border-hairline py-3.5 dark:border-hairline-dark">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] font-medium text-ink-muted dark:text-ink-muted-dark">
            Seasons watched
          </span>
          <span className="text-[14px] font-medium tabular-nums text-ink dark:text-ink-dark">
            {rangeLabel}
          </span>
        </div>

        {chipCount > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: Math.min(chipCount, 30) }, (_, idx) => {
              const num = idx + 1;
              const isWatched = watched.includes(num);
              return (
                <span
                  key={num}
                  className={`inline-flex h-8 min-w-[36px] items-center justify-center rounded-lg px-2 text-[12px] font-semibold tabular-nums ${
                    isWatched
                      ? 'bg-accent text-white dark:bg-accent-dark dark:text-[#121C1A]'
                      : 'bg-surface-muted text-ink-muted/75 dark:bg-surface-muted-dark dark:text-ink-muted-dark/70'
                  }`}
                >
                  S{num}
                </span>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // More info section
  const renderMoreInfo = () => {
    const writersText =
      entry.writers && entry.writers.length > 0 ? entry.writers.join(', ') : undefined;
    const creatorsText = writersText ?? (entry.creator?.trim() || undefined);
    const actorsText =
      entry.actors && entry.actors.length > 0 ? entry.actors.join(', ') : undefined;
    const imdbRatingText = formatImdbRatingText(entry.imdbRating, entry.imdbVotes);

    const hasAny =
      entry.type === 'movie'
        ? Boolean(entry.director) ||
          Boolean(writersText) ||
          Boolean(actorsText) ||
          Boolean(entry.genres?.length) ||
          Boolean(imdbRatingText)
        : Boolean(creatorsText) ||
          Boolean(entry.director) ||
          Boolean(actorsText) ||
          Boolean(entry.genres?.length) ||
          Boolean(imdbRatingText);

    if (!hasAny) return null;

    return (
      <div className="flex flex-col gap-1.5">
        <h3 className="text-[13px] font-semibold text-ink-muted dark:text-ink-muted-dark">
          More info
        </h3>
        <div className="flex flex-col divide-y divide-hairline/75 rounded-2xl bg-surface-muted/45 px-3.5 py-0.5 dark:divide-hairline-dark/75 dark:bg-surface-muted-dark/45">
          {entry.type === 'movie' ? (
            <>
              {entry.director && <InfoRow label="Director">{entry.director}</InfoRow>}
              {writersText && <InfoRow label="Writer(s)">{writersText}</InfoRow>}
            </>
          ) : (
            <>
              {creatorsText && <InfoRow label="Creator(s)">{creatorsText}</InfoRow>}
              {entry.director && <InfoRow label="Director">{entry.director}</InfoRow>}
            </>
          )}
          {actorsText && <InfoRow label="Actors">{actorsText}</InfoRow>}
          {entry.genres && entry.genres.length > 0 && (
            <InfoRow label="Genre">
              <ChipList items={entry.genres} />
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
    );
  };

  return (
    <>
      <div className={`pointer-events-none fixed inset-0 ${zIndexClass} flex justify-center`}>
        <div
          ref={pageRef}
          role="dialog"
          aria-modal="true"
          aria-label={`${entry.title} details`}
          className={`pointer-events-auto relative h-full w-full overflow-hidden bg-canvas text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_18px_48px_rgba(0,0,0,0.22)] dark:bg-canvas-dark dark:text-ink-dark dark:shadow-[0_0_0_1px_rgba(255,255,255,0.05),0_18px_52px_rgba(0,0,0,0.65)] max-[520px]:shadow-none ${
            closing ? 'animate-detail-slide-down' : 'animate-detail-slide-up'
          }`}
          style={{ maxWidth: `${CONFIG.MAX_APP_WIDTH_PX}px` }}
        >
          {/* Floating top controls pinned over the hero */}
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
                aria-label="Entry options"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((prev) => !prev)}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/38 text-white shadow-sm backdrop-blur-md transition-transform duration-150 hover:bg-black/50 active:scale-95"
              >
                <MoreVertical className="h-5 w-5" strokeWidth={2.1} aria-hidden="true" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute top-12 right-0 z-30 min-w-[184px] overflow-hidden rounded-2xl border border-hairline bg-surface py-1 shadow-[0_12px_32px_rgba(31,29,26,0.2)] dark:border-hairline-dark dark:bg-surface-dark dark:shadow-[0_14px_34px_rgba(0,0,0,0.65)]"
                >
                  {onShareCard && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onShareCard(entry);
                      }}
                      className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-[14px] font-medium text-ink transition-colors hover:bg-surface-muted dark:text-ink-dark dark:hover:bg-surface-muted-dark"
                    >
                      <Share2 className="h-4 w-4 shrink-0 text-accent dark:text-accent-dark" aria-hidden="true" />
                      <span>Share as card</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onEdit(entry);
                    }}
                    className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-[14px] font-medium text-ink transition-colors hover:bg-surface-muted dark:text-ink-dark dark:hover:bg-surface-muted-dark"
                  >
                    <Pencil className="h-4 w-4 shrink-0 text-accent dark:text-accent-dark" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                  {canFetchDetails(entry) && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={refreshing}
                      onClick={() => void handleRefresh(true)}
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
                  {onChangeLink && !isSampleItem(entry) && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onChangeLink(entry);
                      }}
                      className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-[14px] font-medium text-ink transition-colors hover:bg-surface-muted dark:text-ink-dark dark:hover:bg-surface-muted-dark"
                    >
                      <Link2 className="h-4 w-4 shrink-0 text-accent dark:text-accent-dark" aria-hidden="true" />
                      <span>{hasLinkedMetadata(entry) ? 'Change linked title' : 'Link to a title'}</span>
                    </button>
                  )}
                  {onUnlink && !isSampleItem(entry) && hasLinkedMetadata(entry) && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setUnlinkConfirmOpen(true);
                      }}
                      className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-[14px] font-medium text-ink transition-colors hover:bg-surface-muted dark:text-ink-dark dark:hover:bg-surface-muted-dark"
                    >
                      <Unlink className="h-4 w-4 shrink-0 text-ink-muted dark:text-ink-muted-dark" aria-hidden="true" />
                      <span>Unlink</span>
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
              )}
            </div>
          </div>

          {/* Persistent top status-bar scrim for icon & button readability */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 right-0 z-10"
            style={{
              height: 'calc(env(safe-area-inset-top, 0px) + 84px)',
              background:
                'linear-gradient(to bottom, rgba(0, 0, 0, 0.58) 0%, rgba(0, 0, 0, 0.28) 54%, rgba(0, 0, 0, 0) 100%)',
            }}
          />

          {/* Scrollable content */}
          <div
            ref={scrollRef}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            className="h-full w-full overflow-y-auto overscroll-y-contain"
          >
            {/* Edge-to-edge hero showing top half of poster */}
            <div
              className="relative w-full overflow-hidden bg-canvas dark:bg-canvas-dark"
              style={{ height: heroHeightCss }}
            >
              <div
                ref={heroMediaRef}
                className="absolute inset-0 will-change-transform"
              >
                {/* Deterministic gradient placeholder with faded first letter */}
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

                {/* Shimmer skeleton while remote hero image loads */}
                {hasPosterCandidate && !posterLoaded && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 animate-pulse bg-black/10 dark:bg-white/5"
                  />
                )}

                {/* Remote poster image cropped to top half */}
                {hasPosterCandidate && (
                  <img
                    ref={posterImgRef}
                    key={activePosterUrl}
                    src={activePosterUrl}
                    alt={`${entry.title} poster`}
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

              {/* Seamless multi-stop vertical gradient fading into page background */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'linear-gradient(to bottom, rgba(var(--page-bg-rgb), 0.08) 0%, rgba(var(--page-bg-rgb), 0.35) 36%, rgba(var(--page-bg-rgb), 0.84) 64%, rgba(var(--page-bg-rgb), 0.97) 82%, var(--page-bg) 100%)',
                }}
              />
            </div>

            {/* Content overlapping the lower, faded portion of the hero */}
            <div
              className="relative z-[2] flex flex-col gap-5 px-[20px]"
              style={{
                marginTop: contentOverlapCss,
                paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 32px)',
              }}
            >
              {/* 1, 2, 3. Title, metadata line, and My rating */}
              <div className="flex flex-col items-start gap-2 text-left">
                <h1 className="font-display text-[30px] font-bold leading-[1.12] tracking-tight text-ink line-clamp-3 break-words dark:text-ink-dark">
                  {entry.title}
                </h1>

                {metaLine && (
                  <p className="text-[14px] font-medium leading-[1.45] text-ink-muted break-words dark:text-ink-muted-dark">
                    {metaLine}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <span className="text-[14px] font-medium text-ink-muted dark:text-ink-muted-dark">
                    My rating:
                  </span>
                  <StarRatingDisplay rating={entry.rating} size="md" />
                </div>
              </div>

              {/* Subtle notice for unresolved / unverified entries */}
              {!isSampleItem(entry) && isUnresolvedItem(entry) && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-hairline bg-surface-muted/45 px-3.5 py-2.5 text-[13px] dark:border-hairline-dark dark:bg-surface-muted-dark/45">
                  <span className="min-w-0 text-ink-muted dark:text-ink-muted-dark">
                    Details not verified
                  </span>
                  {onChangeLink && (
                    <button
                      type="button"
                      onClick={() => onChangeLink(entry)}
                      className="shrink-0 rounded-xl bg-accent/12 px-3 py-1.5 text-[12px] font-semibold text-accent transition-colors hover:bg-accent/20 dark:bg-accent-dark/15 dark:text-accent-dark"
                    >
                      Link to the right title
                    </button>
                  )}
                </div>
              )}

              {/* Skeleton loader directly under title area while loading details */}
              {refreshing && <DetailSkeleton />}

              {/* Inline friendly error + Retry */}
              {!refreshing && fetchFailed && canFetchDetails(entry) && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-surface-muted/45 px-3.5 py-2.5 text-[13px] dark:border-hairline-dark dark:bg-surface-muted-dark/45">
                  <span className="min-w-0 flex-1 text-ink-muted dark:text-ink-muted-dark">
                    Could not load extra details right now. Showing what is saved.
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleRefresh(true)}
                    className="shrink-0 rounded-xl bg-accent/12 px-3 py-1.5 text-[12px] font-semibold text-accent transition-colors hover:bg-accent/20 dark:bg-accent-dark/15 dark:text-accent-dark"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Plot */}
              {entry.plot && <ExpandableText text={entry.plot} />}

              {/* TV Series: Seasons watched */}
              {renderSeasonsWatchedSection()}

              {/* Watched on, Watched in, Re-watchable? */}
              <div className="flex flex-col divide-y divide-hairline border-y border-hairline dark:divide-hairline-dark dark:border-hairline-dark">
                <div className="flex flex-col gap-1.5 py-3">
                  <div className="flex items-center justify-between gap-4 text-[14px]">
                    <span className="shrink-0 text-ink-muted dark:text-ink-muted-dark">
                      Watched on
                    </span>
                    <span className="text-right font-medium tabular-nums text-ink dark:text-ink-dark">
                      {formatLongDate(entry.consumedAt)}
                    </span>
                  </div>

                  {entry.watchedLanguage && (
                    <div className="flex items-center justify-between gap-4 text-[14px]">
                      <span className="shrink-0 text-ink-muted dark:text-ink-muted-dark">
                        Watched in
                      </span>
                      <span className="text-right font-medium text-ink dark:text-ink-dark">
                        {entry.watchedLanguage}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 py-3 text-[14px]">
                  <span className="shrink-0 text-ink-muted dark:text-ink-muted-dark">
                    Re-watchable?
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-ink dark:text-ink-dark">
                    {entry.rewatchable ? (
                      <>
                        <RotateCcw
                          className="h-4 w-4 text-accent dark:text-accent-dark"
                          strokeWidth={2.2}
                          aria-hidden="true"
                        />
                        Yes
                      </>
                    ) : (
                      'No'
                    )}
                  </span>
                </div>
              </div>

              {/* Personal Remarks */}
              {entry.remarks.trim().length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <h3 className="text-[13px] font-semibold text-ink-muted dark:text-ink-muted-dark">
                    Personal Remarks
                  </h3>
                  <p className="whitespace-pre-wrap text-[14.5px] leading-[1.6] text-ink dark:text-ink-dark break-words">
                    {entry.remarks}
                  </p>
                </div>
              )}

              {/* More info */}
              {renderMoreInfo()}

              {/* IMDb button */}
              {entry.imdbId && (
                <button
                  type="button"
                  onClick={() => void openExternalUrl(`https://www.imdb.com/title/${entry.imdbId}/`)}
                  aria-label="View on IMDb"
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-hairline bg-surface-muted/50 px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-surface-muted active:scale-[0.98] dark:border-hairline-dark dark:bg-surface-muted-dark/50 dark:text-ink-dark dark:hover:bg-surface-muted-dark"
                >
                  {IMDB_LOGO_URL ? (
                    <>
                      <img
                        src={IMDB_LOGO_URL}
                        alt="IMDb"
                        className="h-6 w-auto object-contain"
                      />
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

      <ConfirmDialog
        open={confirmOpen}
        title="Delete entry?"
        description={`Remove "${entry.title}" from your shelf? This cannot be undone.`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          onDelete(entry.id);
        }}
      />

      <ConfirmDialog
        open={unlinkConfirmOpen}
        title="Unlink this title?"
        description="This clears the fetched poster, plot, and details. Your rating, date, language, and remarks stay untouched."
        confirmLabel="Unlink"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setUnlinkConfirmOpen(false)}
        onConfirm={() => {
          setUnlinkConfirmOpen(false);
          onUnlink?.(entry);
        }}
      />
    </>
  );
}
