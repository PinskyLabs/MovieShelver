import { useEffect, useRef, useState } from 'react';
import { CalendarRange, Heart, Library } from 'lucide-react';
import { CONFIG } from '../config';
import type { TabKey } from '../types';

interface BottomNavProps {
  activeTab: TabKey;
  onChange: (tab: TabKey) => void;
  wishlistCount?: number;
  showWishlistCount?: boolean;
}

const TABS: Array<{ key: TabKey; label: string; Icon: typeof Library }> = [
  { key: 'timeline', label: 'Timeline', Icon: CalendarRange },
  { key: 'current', label: 'This year', Icon: Library },
  { key: 'wishlist', label: 'Wishlist', Icon: Heart },
];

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

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-1/2 z-30 w-full -translate-x-1/2 border-t border-hairline bg-canvas/92 backdrop-blur-md pb-safe dark:border-hairline-dark dark:bg-canvas-dark/92"
      style={{ maxWidth: `${CONFIG.MAX_APP_WIDTH_PX}px` }}
    >
      <div className="grid h-[64px] grid-cols-3 items-stretch px-1.5">
        {TABS.map(({ key, label, Icon }) => {
          const active = key === activeTab;
          const isWishlist = key === 'wishlist';
          const fillIcon = active && isWishlist;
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
              className="relative flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-accent dark:focus-visible:outline-accent-dark"
            >
              <span
                className={`relative flex h-7 w-11 items-center justify-center rounded-full transition-colors duration-150 ${
                  active
                    ? 'bg-accent-soft text-accent dark:bg-accent-dark-soft dark:text-accent-dark'
                    : 'text-ink-muted dark:text-ink-muted-dark'
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  <Icon
                    className="h-[19px] w-[19px]"
                    strokeWidth={active ? 2.2 : 1.75}
                    fill={fillIcon ? 'currentColor' : 'none'}
                    aria-hidden="true"
                  />
                  {isWishlist && shouldShowBadge && (
                    <span
                      key={popTick}
                      aria-hidden="true"
                      className={`pointer-events-none absolute -top-2 -right-3 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold leading-none tabular-nums text-white ring-2 ring-canvas dark:ring-canvas-dark ${
                        popTick > 0 ? 'animate-badge-pop' : ''
                      }`}
                    >
                      {badgeText}
                    </span>
                  )}
                </span>
              </span>
              <span
                className={`truncate text-[11px] leading-none whitespace-nowrap transition-colors duration-150 ${
                  active
                    ? 'font-semibold text-accent dark:text-accent-dark'
                    : 'font-medium text-ink-muted dark:text-ink-muted-dark'
                }`}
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
