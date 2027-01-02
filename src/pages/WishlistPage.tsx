import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { CONFIG, getPriorityConfig } from '../config';
import type { ImageVisibilitySettings, WishlistItem } from '../types';
import { findMatchesInIndex, matchesTitleQuery, type EntryMatchIndex } from '../utils/match';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyNotebookIllustration } from '../components/EmptyNotebookIllustration';
import {
  EmptySearchState,
  PULL_SEARCH_BAR_HEIGHT,
  PullDownSearchBar,
  useDebouncedValue,
  usePullDownSearch,
} from '../components/PullDownSearchBar';
import { WishlistTile, type WishlistSwipeAction } from '../components/WishlistTile';

interface WishlistPageProps {
  items: WishlistItem[];
  entryMatchIndex: EntryMatchIndex;
  isDark: boolean;
  imageVisibility: ImageVisibilitySettings;
  onAddNew: () => void;
  onSelectItem: (item: WishlistItem) => void;
  onRecordItem: (item: WishlistItem) => void;
  onDeleteItem: (id: string) => Promise<void>;
  searchQuery: string;
  onSearchQueryChange: (next: string) => void;
  registerSearchClear?: (clearFn: () => void) => void;
}

export function WishlistPage({
  items,
  entryMatchIndex,
  isDark,
  imageVisibility,
  onAddNew,
  onSelectItem,
  onRecordItem,
  onDeleteItem,
  searchQuery,
  onSearchQueryChange,
  registerSearchClear,
}: WishlistPageProps) {
  const [openSwipe, setOpenSwipe] = useState<{
    id: string;
    action: Exclude<WishlistSwipeAction, null>;
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<WishlistItem | null>(null);
  const [isSearchFocused, setIsSearchFocused] = useState(false);

  const debouncedQuery = useDebouncedValue(searchQuery, 150);
  const isSearchActive = debouncedQuery.trim().length > 0;

  const search = usePullDownSearch({
    query: searchQuery,
    onQueryChange: onSearchQueryChange,
    resetToken: 'wishlist',
  });

  useEffect(() => {
    registerSearchClear?.(search.clearAndHide);
  }, [registerSearchClear, search.clearAndHide]);

  // Track whether the pull-down search bar is focused so the floating Add button
  // stays hidden while the on-screen keyboard is open.
  useEffect(() => {
    let blurTimer: number | null = null;

    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (target && search.barRef.current?.contains(target)) {
        if (blurTimer !== null) {
          window.clearTimeout(blurTimer);
          blurTimer = null;
        }
        setIsSearchFocused(true);
      }
    };

    const handleFocusOut = (event: FocusEvent) => {
      const nextTarget = event.relatedTarget as Node | null;
      if (nextTarget && search.barRef.current?.contains(nextTarget)) {
        return;
      }
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
      }
      blurTimer = window.setTimeout(() => {
        blurTimer = null;
        if (search.barRef.current?.contains(document.activeElement)) {
          return;
        }
        setIsSearchFocused(false);
      }, 60);
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    return () => {
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
      }
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
    };
  }, [search.barRef]);

  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) => {
      const orderA = getPriorityConfig(a.priority).sortOrder;
      const orderB = getPriorityConfig(b.priority).sortOrder;
      if (orderA !== orderB) return orderA - orderB;

      const dateCmp = b.recordedAt.localeCompare(a.recordedAt);
      if (dateCmp !== 0) return dateCmp;

      return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
    });
  }, [items]);

  const visibleItems = useMemo(() => {
    if (!isSearchActive) return sortedItems;
    return sortedItems.filter((item) => matchesTitleQuery(item.title, debouncedQuery));
  }, [sortedItems, isSearchActive, debouncedQuery]);

  return (
    <div className="wishlist-paper flex h-dvh flex-col pt-[env(safe-area-inset-top,0px)]">
      <div
        ref={search.scrollRef}
        onScroll={search.onScroll}
        className="flex-1 overflow-y-auto overscroll-y-contain px-4 [scroll-snap-type:y_proximity]"
      >
        <div
          className="flex flex-col"
          style={{
            minHeight: `calc(100% + ${PULL_SEARCH_BAR_HEIGHT}px)`,
            paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 148px)',
          }}
        >
          <PullDownSearchBar
            query={searchQuery}
            onQueryChange={onSearchQueryChange}
            placeholder="Search wishlist…"
            ariaLabel="Search wishlist"
            controller={search}
          />

          <div className="flex flex-1 snap-start flex-col pt-4">
            {/* Header with handwritten title only */}
            <header className="pb-4">
              <h1 className="font-display text-[36px] font-semibold leading-none tracking-tight text-ink dark:text-ink-dark">
                Wishlist
              </h1>
            </header>

            {isSearchActive && visibleItems.length === 0 ? (
              <EmptySearchState query={debouncedQuery} />
            ) : sortedItems.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
                <EmptyNotebookIllustration className="h-28 w-44" />
                <p className="font-sans mt-5 max-w-[270px] text-[15px] leading-[1.55] text-ink-muted dark:text-ink-muted-dark">
                  Your wishlist is empty. Tap + Add to note something you want to watch or read.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {visibleItems.map((item) => (
                  <WishlistTile
                    key={item.id}
                    item={item}
                    isDark={isDark}
                    hideImage={!imageVisibility[item.type]}
                    isRecorded={findMatchesInIndex(item, entryMatchIndex).length > 0}
                    openAction={openSwipe?.id === item.id ? openSwipe.action : null}
                    onOpenActionChange={(action) => {
                      setOpenSwipe(action ? { id: item.id, action } : null);
                    }}
                    onSelect={onSelectItem}
                    onRecordIt={onRecordItem}
                    onRequestDelete={(target) => setPendingDelete(target)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Floating bottom-center Add button (hidden while search bar is focused / keyboard open) */}
      {!isSearchFocused && (
        <div
          className="pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom,0px)+80px)] left-1/2 z-20 flex w-full -translate-x-1/2 justify-center px-4"
          style={{ maxWidth: `${CONFIG.MAX_APP_WIDTH_PX}px` }}
        >
          <button
            type="button"
            onClick={onAddNew}
            aria-label="Add to wishlist"
            className="pointer-events-auto inline-flex min-h-[48px] min-w-[120px] items-center justify-center gap-1.5 rounded-full bg-accent px-6 text-[15px] font-semibold text-white shadow-[0_6px_20px_rgba(58,102,96,0.35)] transition-transform duration-150 hover:bg-accent-hover active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:bg-accent-dark dark:text-[#121C1A] dark:shadow-[0_6px_22px_rgba(0,0,0,0.45)] dark:focus-visible:outline-accent-dark"
          >
            <Plus className="h-5 w-5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
            <span className="font-display">Add</span>
          </button>
        </div>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Remove from wishlist?"
        description={
          pendingDelete
            ? `Remove "${pendingDelete.title}" from your wishlist? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return;
          const targetId = pendingDelete.id;
          setPendingDelete(null);
          void onDeleteItem(targetId);
        }}
      />
    </div>
  );
}
