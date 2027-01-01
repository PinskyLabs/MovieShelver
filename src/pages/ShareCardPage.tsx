import { useCallback, useEffect, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { ArrowLeft, Loader2, Share2 } from 'lucide-react';
import { CONFIG } from '../config';
import type { Entry } from '../types';
import { isSampleItem } from '../utils/linkState';
import {
  buildShareCardFileName,
  loadEntryArtworkDataUrl,
  shareOrDownloadCardPng,
  type ArtworkLoadResult,
} from '../utils/shareCard';
import { Chips, type ChipOption } from '../components/Chips';
import {
  SHARE_CARD_COLORS,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  ShareCard,
  type ShareCardStyle,
} from '../components/ShareCard';
import type { ToastState } from '../components/Toast';

interface ShareCardPageProps {
  entry: Entry;
  timesCount: number;
  isDark: boolean;
  onClose: () => void;
  onToast: (toast: ToastState) => void;
  registerCloseGuard?: (guard: () => void) => void;
}

const STYLE_OPTIONS: readonly ChipOption<ShareCardStyle>[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

async function waitForFontsBriefly(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
    ]);
  } catch {
    // Proceed with fallback fonts
  }
}

export function ShareCardPage({
  entry,
  timesCount,
  isDark,
  onClose,
  onToast,
  registerCloseGuard,
}: ShareCardPageProps) {
  const hasRemark = entry.remarks.trim().length > 0;
  const [includeRemark, setIncludeRemark] = useState(hasRemark);
  const [cardStyle, setCardStyle] = useState<ShareCardStyle>(isDark ? 'dark' : 'light');
  const [artwork, setArtwork] = useState<ArtworkLoadResult>({
    dataUrl: null,
    method: 'none',
  });
  const [loadingArtwork, setLoadingArtwork] = useState(true);
  const [exporting, setExporting] = useState(false);

  const previewFrameRef = useRef<HTMLDivElement>(null);
  const exportCardRef = useRef<HTMLDivElement>(null);
  const exportingRef = useRef(false);
  const artworkPromiseRef = useRef<Promise<ArtworkLoadResult> | null>(null);
  const [previewWidth, setPreviewWidth] = useState(() => {
    if (typeof window === 'undefined') return 328;
    return Math.round(Math.min(window.innerWidth, CONFIG.MAX_APP_WIDTH_PX) - 32);
  });

  useEffect(() => {
    registerCloseGuard?.(onClose);
  }, [registerCloseGuard, onClose]);

  useEffect(() => {
    if (isSampleItem(entry) || entry.linkState === 'unresolved') {
      const empty: ArtworkLoadResult = { dataUrl: null, method: 'none' };
      artworkPromiseRef.current = Promise.resolve(empty);
      setArtwork(empty);
      setLoadingArtwork(false);
      return;
    }

    let active = true;
    setLoadingArtwork(true);
    const promise = loadEntryArtworkDataUrl(entry);
    artworkPromiseRef.current = promise;

    void promise
      .then((result) => {
        if (!active) return;
        setArtwork(result);
      })
      .finally(() => {
        if (!active) return;
        setLoadingArtwork(false);
      });

    return () => {
      active = false;
    };
  }, [entry]);

  useEffect(() => {
    const el = previewFrameRef.current;
    if (!el) return;

    const updateSize = () => {
      const width = Math.round(el.clientWidth);
      if (width > 0) setPreviewWidth(width);
    };
    updateSize();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateSize);
      return () => window.removeEventListener('resize', updateSize);
    }

    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const wholePreviewWidth = Math.max(1, Math.round(previewWidth));
  const wholePreviewHeight = Math.round((wholePreviewWidth * SHARE_CARD_HEIGHT) / SHARE_CARD_WIDTH);
  const cardBgColor = SHARE_CARD_COLORS[cardStyle].bg;

  const handleShare = useCallback(async () => {
    if (exportingRef.current) return;
    exportingRef.current = true;
    setExporting(true);

    try {
      // Ensure artwork loading has settled before capturing
      let resolvedArtwork = artwork;
      if (loadingArtwork && artworkPromiseRef.current) {
        resolvedArtwork = await artworkPromiseRef.current;
        setArtwork(resolvedArtwork);
        setLoadingArtwork(false);
        // Wait a frame so the offscreen export DOM renders the resolved data URL
        await new Promise<void>((resolve) =>
          window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()))
        );
      }

      const node = exportCardRef.current;
      if (!node) {
        throw new Error('Card element missing');
      }

      await waitForFontsBriefly();

      let pngDataUrl: string;
      try {
        pngDataUrl = await toPng(node, {
          width: SHARE_CARD_WIDTH,
          height: SHARE_CARD_HEIGHT,
          pixelRatio: 1,
          backgroundColor: cardBgColor,
          cacheBust: false,
        });
      } catch {
        // Retry skipping external font stylesheet embedding (e.g. offline/CORS)
        pngDataUrl = await toPng(node, {
          width: SHARE_CARD_WIDTH,
          height: SHARE_CARD_HEIGHT,
          pixelRatio: 1,
          backgroundColor: cardBgColor,
          cacheBust: false,
          skipFonts: true,
        });
      }

      const fileName = buildShareCardFileName(entry.title);
      const outcome = await shareOrDownloadCardPng(pngDataUrl, fileName, entry.title);

      if (resolvedArtwork.method === 'failed') {
        onToast({ message: "Couldn't include the artwork this time" });
      } else if (outcome === 'downloaded') {
        onToast({ message: 'Card saved to your downloads' });
      }
    } catch {
      onToast({
        message: "Couldn't create the card. Try again.",
        variant: 'error',
        actionLabel: 'Retry',
        onAction: () => {
          void handleShare();
        },
      });
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  }, [artwork, loadingArtwork, cardBgColor, entry.title, onToast]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share card"
      className="animate-slide-in-right fixed inset-0 left-1/2 z-[65] flex h-dvh w-full -translate-x-1/2 flex-col bg-canvas text-ink dark:bg-canvas-dark dark:text-ink-dark"
      style={{ maxWidth: `${CONFIG.MAX_APP_WIDTH_PX}px` }}
    >
      {/* Top bar: Back arrow | Share card | Share button */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-hairline/70 bg-canvas/95 px-2.5 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] pb-2.5 backdrop-blur-md dark:border-hairline-dark/70 dark:bg-canvas-dark/95">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-muted active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:text-ink-dark dark:hover:bg-surface-muted-dark dark:focus-visible:outline-accent-dark"
        >
          <ArrowLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        </button>

        <h1 className="font-display shrink-0 whitespace-nowrap text-[19px] font-semibold tracking-tight text-ink dark:text-ink-dark">
          Share card
        </h1>

        <button
          type="button"
          onClick={() => void handleShare()}
          aria-busy={exporting}
          className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-accent px-3.5 text-[14px] font-semibold text-white shadow-[0_3px_12px_rgba(58,102,96,0.25)] transition-transform duration-150 hover:bg-accent-hover active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:bg-accent-dark dark:text-[#121C1A] dark:shadow-none"
        >
          {exporting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Share2 className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
          )}
          <span>{exporting ? 'Creating…' : 'Share'}</span>
        </button>
      </header>

      {/* Scrollable preview + controls */}
      <div className="flex-1 overflow-y-auto overscroll-y-contain px-4 pt-4 pb-[calc(env(safe-area-inset-bottom,0px)+1.75rem)]">
        {/* Live preview rendered natively at whole-pixel width (no fractional transform scaling) */}
        <div
          ref={previewFrameRef}
          className="relative mx-auto w-full overflow-hidden rounded-[16px] border border-hairline shadow-[0_10px_30px_rgba(31,29,26,0.12)] dark:border-hairline-dark dark:shadow-[0_12px_34px_rgba(0,0,0,0.5)]"
          style={{ height: `${wholePreviewHeight}px`, backgroundColor: cardBgColor }}
        >
          <ShareCard
            entry={entry}
            timesCount={timesCount}
            artworkDataUrl={artwork.dataUrl}
            includeRemark={includeRemark}
            cardStyle={cardStyle}
            cardWidth={wholePreviewWidth}
          />

          {loadingArtwork && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-3 right-3 z-10 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm"
            >
              <Loader2 className="h-3 w-3 animate-spin" />
              <span>Loading art…</span>
            </div>
          )}
        </div>

        {/* Toggles under preview */}
        <div className="mt-5 flex flex-col gap-3">
          {hasRemark && (
            <button
              type="button"
              role="switch"
              aria-checked={includeRemark}
              onClick={() => setIncludeRemark((prev) => !prev)}
              className="flex min-h-[54px] w-full items-center justify-between gap-3 rounded-[16px] border border-hairline bg-surface px-4 py-2.5 text-left transition-colors hover:bg-surface-muted/50 dark:border-hairline-dark dark:bg-surface-dark dark:hover:bg-surface-muted-dark/50"
            >
              <span className="text-[14px] font-medium text-ink dark:text-ink-dark">
                Include my remark
              </span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 ${
                  includeRemark
                    ? 'bg-accent dark:bg-accent-dark'
                    : 'bg-[#D5CFC4] dark:bg-[#3A352E]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                    includeRemark ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>
          )}

          <div className="flex flex-col gap-2">
            <span className="px-1 text-[13px] font-semibold text-ink-muted dark:text-ink-muted-dark">
              Card style
            </span>
            <Chips
              options={STYLE_OPTIONS}
              value={cardStyle}
              onChange={setCardStyle}
              ariaLabel="Card style"
              size="md"
            />
          </div>
        </div>
      </div>

      {/* Hidden unscaled 1080×1350 card for pixel-exact PNG export */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-10000px',
          top: 0,
          width: `${SHARE_CARD_WIDTH}px`,
          height: `${SHARE_CARD_HEIGHT}px`,
          pointerEvents: 'none',
          overflow: 'hidden',
        }}
      >
        <ShareCard
          ref={exportCardRef}
          entry={entry}
          timesCount={timesCount}
          artworkDataUrl={artwork.dataUrl}
          includeRemark={includeRemark}
          cardStyle={cardStyle}
          cardWidth={SHARE_CARD_WIDTH}
        />
      </div>
    </div>
  );
}
