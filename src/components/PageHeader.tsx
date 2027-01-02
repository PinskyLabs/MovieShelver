import { useCallback, useEffect, useRef, useState, type ReactNode, type UIEvent } from 'react';

/**
 * Tracks whether a scroll container has scrolled past a small threshold so a
 * pinned header can fade in its subtle bottom border/shadow without shifting layout.
 */
export function useScrollShadow(thresholdPx = 4) {
  const [scrolled, setScrolled] = useState(false);

  const onScroll = useCallback(
    (event: UIEvent<HTMLElement>) => {
      const next = event.currentTarget.scrollTop > thresholdPx;
      setScrolled((prev) => (prev === next ? prev : next));
    },
    [thresholdPx]
  );

  return { scrolled, setScrolled, onScroll };
}

interface PageHeaderProps {
  children: ReactNode;
  scrolled?: boolean;
  bgClassName?: string;
  className?: string;
}

/**
 * Shared pinned top header placed outside the scroll container inside a flex column.
 * - Fully opaque background so scrolled content never shows behind it.
 * - Respects env(safe-area-inset-top, 0px).
 * - Fades in a thin bottom border and soft shadow only when content scrolls beneath it.
 * - Writes its live height to --pinned-header-offset on its parent so focused form
 *   fields inside the sibling scroll container clear the header on keyboard open.
 */
export function PageHeader({
  children,
  scrolled = false,
  bgClassName = 'bg-canvas dark:bg-canvas-dark',
  className = '',
}: PageHeaderProps) {
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = headerRef.current;
    const parent = el?.parentElement;
    if (!el || !parent) return undefined;

    const applyOffset = () => {
      parent.style.setProperty('--pinned-header-offset', `${el.offsetHeight}px`);
    };

    applyOffset();

    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }

    const observer = new ResizeObserver(applyOffset);
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <header
      ref={headerRef}
      className={`relative z-20 shrink-0 pt-[env(safe-area-inset-top,0px)] ${bgClassName}`}
    >
      <div className={className}>{children}</div>

      {/* Bottom border & soft shadow fade in via opacity only (zero height shift) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-px bg-hairline transition-opacity duration-150 dark:bg-hairline-dark ${
          scrolled ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-2 shadow-[0_2px_6px_rgba(31,29,26,0.06)] transition-opacity duration-150 dark:shadow-[0_2px_8px_rgba(0,0,0,0.4)] ${
          scrolled ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </header>
  );
}
