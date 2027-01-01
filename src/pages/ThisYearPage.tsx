import { Plus } from 'lucide-react';
import { CONFIG } from '../config';
import type { Entry, EntryType, ImageVisibilitySettings, SortOption } from '../types';
import { sortEntries } from '../utils/sort';
import { BrandIcon } from '../components/BrandIcon';
import { Chips, type ChipOption } from '../components/Chips';
import { EmptyShelfIllustration } from '../components/EmptyShelfIllustration';
import { SortControl } from '../components/SortControl';
import { Tile } from '../components/Tile';

const TYPE_OPTIONS: readonly ChipOption<EntryType>[] = [
  { value: 'movie', label: 'Movies' },
  { value: 'tv', label: 'TV Series' },
  { value: 'book', label: 'Books' },
];

interface ThisYearPageProps {
  currentYear: number;
  selectedType: EntryType;
  onSelectType: (type: EntryType) => void;
  sortOption: SortOption;
  onSortChange: (sort: SortOption) => void;
  entries: Entry[];
  isDark: boolean;
  imageVisibility: ImageVisibilitySettings;
  onSelectEntry: (entry: Entry) => void;
  onAddNew: () => void;
  isSimulatedDate: boolean;
}

export function ThisYearPage({
  currentYear,
  selectedType,
  onSelectType,
  sortOption,
  onSortChange,
  entries,
  isDark,
  imageVisibility,
  onSelectEntry,
  onAddNew,
  isSimulatedDate,
}: ThisYearPageProps) {
  const filtered = entries.filter((entry) => entry.type === selectedType);
  const sorted = sortEntries(filtered, sortOption);

  return (
    <div className="flex min-h-dvh flex-col px-4 pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-safe-nav">
      {/* Header */}
      <header className="flex items-center justify-between pb-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandIcon className="h-8 w-8 shrink-0" />
          <h1 className="font-display text-[22px] font-semibold tracking-tight text-ink dark:text-ink-dark truncate">
            {CONFIG.APP_NAME}
          </h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className="font-display text-[28px] leading-none font-medium tabular-nums text-ink-muted dark:text-ink-muted-dark"
            title={isSimulatedDate ? 'Simulated year active' : undefined}
          >
            {currentYear}
          </span>
        </div>
      </header>

      {/* Segmented type chips */}
      <Chips
        options={TYPE_OPTIONS}
        value={selectedType}
        onChange={onSelectType}
        ariaLabel="Filter by category"
        size="lg"
      />

      {/* Sort & count row */}
      <div className="mt-2 mb-3 flex items-center justify-between px-0.5">
        <span className="text-[13px] font-medium tabular-nums text-ink-muted dark:text-ink-muted-dark">
          {filtered.length} {filtered.length === 1 ? 'entry' : 'entries'}
        </span>
        <SortControl value={sortOption} onChange={onSortChange} />
      </div>

      {/* Content */}
      {sorted.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-14 text-center">
          <EmptyShelfIllustration className="h-28 w-44" />
          <p className="mt-5 max-w-[260px] text-[15px] leading-[1.55] text-ink-muted dark:text-ink-muted-dark">
            Nothing here yet. Tap + to add your first one.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-3.5 gap-y-5">
          {sorted.map((entry) => (
            <Tile
              key={entry.id}
              entry={entry}
              isDark={isDark}
              onSelect={onSelectEntry}
              showYear
              hideImage={!imageVisibility[entry.type]}
            />
          ))}
        </div>
      )}

      {/* Floating Action Button positioned safely inside the phone container above bottom nav */}
      <div
        className="pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom,0px)+4.95rem)] left-1/2 z-20 flex w-full -translate-x-1/2 justify-end px-4"
        style={{ maxWidth: `${CONFIG.MAX_APP_WIDTH_PX}px` }}
      >
        <button
          type="button"
          onClick={onAddNew}
          aria-label="Add new entry"
          className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-[18px] bg-accent text-white shadow-[0_6px_20px_rgba(58,102,96,0.35)] transition-transform duration-150 hover:bg-accent-hover active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:bg-accent-dark dark:text-[#121C1A] dark:shadow-[0_6px_22px_rgba(0,0,0,0.45)]"
        >
          <Plus className="h-6 w-6" strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
