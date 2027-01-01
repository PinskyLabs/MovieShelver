import { ArrowLeft } from 'lucide-react';
import type { Entry, EntryType, ImageVisibilitySettings, SortOption } from '../types';
import { sortEntries } from '../utils/sort';
import { getTypeLabel } from '../utils/summary';
import { EmptyShelfIllustration } from '../components/EmptyShelfIllustration';
import { SortControl } from '../components/SortControl';
import { Tile } from '../components/Tile';

interface YearDetailPageProps {
  year: number;
  type: EntryType;
  entries: Entry[];
  sortOption: SortOption;
  onSortChange: (sort: SortOption) => void;
  isDark: boolean;
  imageVisibility: ImageVisibilitySettings;
  onBack: () => void;
  onSelectEntry: (entry: Entry) => void;
}

export function YearDetailPage({
  year,
  type,
  entries,
  sortOption,
  onSortChange,
  isDark,
  imageVisibility,
  onBack,
  onSelectEntry,
}: YearDetailPageProps) {
  const sorted = sortEntries(entries, sortOption);

  return (
    <div className="flex min-h-dvh flex-col px-4 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)] pb-safe-nav">
      <header className="flex items-center gap-2 pb-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Timeline"
          className="-ml-2 flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl text-ink transition-colors hover:bg-surface-muted active:scale-95 dark:text-ink-dark dark:hover:bg-surface-muted-dark"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[22px] font-semibold tracking-tight text-ink dark:text-ink-dark truncate">
            {getTypeLabel(type, true)} · <span className="tabular-nums">{year}</span>
          </h1>
        </div>
      </header>

      <div className="mb-3 flex items-center justify-between px-0.5">
        <span className="text-[13px] font-medium tabular-nums text-ink-muted dark:text-ink-muted-dark">
          {sorted.length} {sorted.length === 1 ? 'entry' : 'entries'}
        </span>
        <SortControl value={sortOption} onChange={onSortChange} />
      </div>

      {sorted.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
          <EmptyShelfIllustration className="h-28 w-44" />
          <p className="mt-4 text-[15px] text-ink-muted dark:text-ink-muted-dark">
            Nothing logged for this category in {year}.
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
              hideImage={!imageVisibility[entry.type]}
            />
          ))}
        </div>
      )}
    </div>
  );
}
