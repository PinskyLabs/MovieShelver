import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { getPriorityConfig } from '../config';
import type { ImageVisibilitySettings, WishlistItem } from '../types';
import { findMatchesInIndex, type EntryMatchIndex } from '../utils/match';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyNotebookIllustration } from '../components/EmptyNotebookIllustration';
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
}: WishlistPageProps) {
  const [openSwipe, setOpenSwipe] = useState<{
    id: string;
    action: Exclude<WishlistSwipeAction, null>;
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<WishlistItem | null>(null);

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

  return (
    <div className="wishlist-paper flex min-h-dvh flex-col px-4 pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-safe-nav">
      {/* Header with handwritten title and Add + pill button */}
      <header className="flex items-center justify-between gap-3 pb-4">
        <h1 className="font-display text-[42px] font-semibold leading-none tracking-tight text-ink dark:text-ink-dark">
          Wishlist
        </h1>

        <button
          type="button"
          onClick={onAddNew}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-full bg-accent px-4 text-[14px] font-semibold text-white shadow-[0_3px_12px_rgba(58,102,96,0.28)] transition-transform duration-150 hover:bg-accent-hover active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:bg-accent-dark dark:text-[#121C1A] dark:shadow-[0_3px_12px_rgba(0,0,0,0.4)]"
        >
          <span className="font-display">Add</span>
          <Plus className="font-display h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
        </button>
      </header>

      {sortedItems.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
          <EmptyNotebookIllustration className="h-28 w-44" />
          <p className="font-sans mt-5 max-w-[270px] text-[15px] leading-[1.55] text-ink-muted dark:text-ink-muted-dark">
            Your wishlist is empty. Tap Add + to note something you want to watch or read.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {sortedItems.map((item) => (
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
