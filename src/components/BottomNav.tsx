import { useEffect, useId, useRef, useState } from 'react';
import { Heart } from 'lucide-react';
import { CONFIG } from '../config';
import type { TabKey } from '../types';

interface BottomNavProps {
  activeTab: TabKey;
  onChange: (tab: TabKey) => void;
  wishlistCount?: number;
  showWishlistCount?: boolean;
}

interface TabIconProps {
  className?: string;
  strokeWidth?: number;
  fill?: string;
  'aria-hidden'?: boolean;
}

/**
 * Calendar-range icon for "Timeline" matching Lucide's CalendarRange geometry.
 * Renders an outline variant when inactive and a solid filled variant with
 * true transparent cutouts for the header divider and date-range marks when active,
 * cross-fading over 150 ms with zero layout shift.
 */
function TimelineIcon({
  className,
  strokeWidth = 1.75,
  fill = 'none',
  'aria-hidden': ariaHidden,
}: TabIconProps) {
  const isFilled = fill !== 'none';
  const maskId = useId();

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      className={className}
      aria-hidden={ariaHidden}
    >
      <defs>
        <mask id={maskId}>
          <rect x="0" y="0" width="24" height="24" fill="black" />
          <rect x="3" y="4" width="18" height="18" rx="2" fill="white" />
          {/* Header divider & date-range cutouts */}
          <path d="M3 10h18" stroke="black" strokeWidth="1.9" />
          <path d="M17 14h-6" stroke="black" strokeWidth="2" strokeLinecap="round" />
          <path d="M13 18H7" stroke="black" strokeWidth="2" strokeLinecap="round" />
          <path d="M7 14h.01" stroke="black" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M17 18h.01" stroke="black" strokeWidth="2.1" strokeLinecap="round" />
        </mask>
      </defs>

      {/* Outline variant (inactive) */}
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="transition-opacity duration-150 ease-out motion-reduce:transition-none"
        style={{ opacity: isFilled ? 0 : 1 }}
      >
        <rect width="18" height="18" x="3" y="4" rx="2" />
        <path d="M16 2v4" />
        <path d="M3 10h18" />
        <path d="M8 2v4" />
        <path d="M17 14h-6" />
        <path d="M13 18H7" />
        <path d="M7 14h.01" />
        <path d="M17 18h.01" />
      </g>

      {/* Solid filled variant with cutouts (active) */}
      <g
        className="transition-opacity duration-150 ease-out motion-reduce:transition-none"
        style={{ opacity: isFilled ? 1 : 0 }}
      >
        <path
          d="M16 2v4M8 2v4"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
        />
        <rect
          x="3"
          y="4"
          width="18"
          height="18"
          rx="2"
          fill="currentColor"
          mask={`url(#${maskId})`}
        />
      </g>
    </svg>
  );
}

/**
 * Books-on-a-shelf icon for "This year" with closed book shapes so it renders
 * crisply as an outline when inactive and solidly filled when active.
 */
function ThisYearIcon({
  className,
  strokeWidth = 1.75,
  fill = 'none',
  'aria-hidden': ariaHidden,
}: TabIconProps) {
  const isFilled = fill !== 'none';
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      className={className}
      fill={fill}
      stroke={isFilled ? 'none' : 'currentColor'}
      strokeWidth={isFilled ? 0 : strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={ariaHidden}
    >
      <rect x="2.8" y="4" width="4" height="16" rx="1" />
      <rect x="8.6" y="7" width="4" height="13" rx="1" />
      <g transform="rotate(12 14.2 19.4)">
        <rect x="14.2" y="5.4" width="4" height="14" rx="1" />
      </g>
    </svg>
  );
}

const TABS: Array<{
  key: TabKey;
  label: string;
  Icon: typeof TimelineIcon | typeof ThisYearIcon | typeof Heart;
}> = [
  { key: 'timeline', label: 'Timeline', Icon: TimelineIcon },
  { key: 'current', label: 'This year', Icon: ThisYearIcon },
  { key: 'wishlist', label: 'Wishlist', Icon: Heart },
];

function getTabClasses(key: TabKey, active: boolean) {
  if (key === 'wishlist') {
    return {
      pill: active ? 'bg-[var(--tab-wishlist-bg)]' : '',
      icon: active ? 'text-[var(--tab-wishlist)]' : 'text-[var(--tab-wishlist-soft)]',
      label: active
        ? 'font-semibold text-[var(--tab-wishlist)]'
        : 'font-medium text-ink-muted dark:text-ink-muted-dark',
      focus: 'focus-visible:outline-[var(--tab-wishlist)]',
    };
  }

  if (key === 'timeline') {
    return {
      pill: active ? 'bg-[var(--tab-timeline-bg)]' : '',
      icon: active ? 'text-[var(--tab-timeline)]' : 'text-[var(--tab-timeline-soft)]',
      label: active
        ? 'font-semibold text-[var(--tab-timeline)]'
        : 'font-medium text-ink-muted dark:text-ink-muted-dark',
      focus: 'focus-visible:outline-[var(--tab-timeline)]',
    };
  }

  return {
    pill: active ? 'bg-[var(--tab-current-bg)]' : '',
    icon: active ? 'text-[var(--tab-current)]' : 'text-[var(--tab-current-soft)]',
    label: active
      ? 'font-semibold text-[var(--tab-current)]'
      : 'font-medium text-ink-muted dark:text-ink-muted-dark',
    focus: 'focus-visible:outline-[var(--tab-current)]',
  };
}

export function BottomNav({
  activeTab,
  onChange,
  wishlistCount,
  showWishlistCount = true,
}: BottomNavProps) {
  const prevCountRef = useRef<number | null>(null);
  const [popTick, setPopTick] = useState(0);

  useEffect(() => {
    if (wishlistCount === undefined) return;
    if (prevCountRef.current === null) {
      prevCountRef.current = wishlistCount;
      return;
    }
    if (prevCountRef.current !== wishlistCount) {
      prevCountRef.current = wishlistCount;
      if (wishlistCount > 0) {
        setPopTick((tick) => tick + 1);
      }
    }
  }, [wishlistCount]);

  const resolvedCount = wishlistCount ?? 0;
  const shouldShowBadge = showWishlistCount && resolvedCount > 0;
  const badgeText = resolvedCount > 99 ? '99+' : String(resolvedCount);

  const activeIndex = Math.max(0, TABS.findIndex((t) => t.key === activeTab));
  const activePillBg =
    activeTab === 'wishlist'
      ? 'bg-[var(--tab-wishlist-bg)]'
      : activeTab === 'timeline'
        ? 'bg-[var(--tab-timeline-bg)]'
        : 'bg-[var(--tab-current-bg)]';

  return (
    <nav
      aria-label="Primary navigation"
      className="relative z-30 w-full shrink-0 border-t border-hairline bg-canvas/95 backdrop-blur-md pb-safe dark:border-hairline-dark dark:bg-canvas-dark/95"
      style={{ maxWidth: `${CONFIG.MAX_APP_WIDTH_PX}px` }}
    >
      <div
        className="relative grid grid-cols-3 items-stretch"
        style={{ height: 'var(--bottom-bar-height)' }}
      >
        {/* Sliding active indicator pill aligned directly behind the active tab icon */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-0 flex w-1/3 flex-col items-center justify-center transition-transform duration-[220ms] ease-out motion-reduce:transition-none"
          style={{
            transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
            gap: 'var(--bottom-bar-gap)',
          }}
        >
          <span
            className={`rounded-full transition-colors duration-[220ms] ease-out motion-reduce:transition-none ${activePillBg}`}
            style={{
              width: 'var(--bottom-bar-pill-width)',
              height: 'var(--bottom-bar-pill-height)',
            }}
          />
          <span
            className="invisible text-[length:var(--bottom-bar-label-size)] leading-none"
          >
            A
          </span>
        </div>

        {TABS.map(({ key, label, Icon }) => {
          const active = key === activeTab;
          const isWishlist = key === 'wishlist';
          const fillIcon = active;
          const styles = getTabClasses(key, active);
          const ariaLabel =
            isWishlist && shouldShowBadge
              ? `${label}, ${resolvedCount} ${resolvedCount === 1 ? 'item' : 'items'}`
              : label;

          return (
            <button
              key={key}
              type="button"
              onClick={() => onChange(key)}
              aria-label={ariaLabel}
              aria-current={active ? 'page' : undefined}
              className={`relative z-10 flex h-full w-full min-w-0 flex-col items-center justify-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-4px] ${styles.focus}`}
              style={{ gap: 'var(--bottom-bar-gap)' }}
            >
              <span
                className="relative flex items-center justify-center rounded-full"
                style={{
                  width: 'var(--bottom-bar-pill-width)',
                  height: 'var(--bottom-bar-pill-height)',
                }}
              >
                <span className="relative inline-flex items-center justify-center">
                  <Icon
                    className={`h-[var(--bottom-bar-icon-size)] w-[var(--bottom-bar-icon-size)] transition-colors duration-150 ${styles.icon}`}
                    strokeWidth={active ? 2.2 : 1.75}
                    fill={fillIcon ? 'currentColor' : 'none'}
                    aria-hidden={true}
                  />
                  {isWishlist && shouldShowBadge && (
                    <span
                      key={popTick}
                      aria-hidden="true"
                      className={`pointer-events-none absolute -top-2 -right-3.5 inline-flex h-[var(--bottom-bar-badge-size)] min-w-[var(--bottom-bar-badge-size)] items-center justify-center rounded-full bg-[var(--tab-wishlist-badge-bg)] px-1.5 text-[length:var(--bottom-bar-badge-font-size)] font-bold leading-none tabular-nums text-white ring-2 ring-canvas dark:ring-canvas-dark ${
                        popTick > 0 ? 'animate-badge-pop' : ''
                      }`}
                    >
                      {badgeText}
                    </span>
                  )}
                </span>
              </span>
              <span
                className={`truncate text-[length:var(--bottom-bar-label-size)] leading-none whitespace-nowrap transition-colors duration-150 ${styles.label}`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
