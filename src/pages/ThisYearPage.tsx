import { useEffect, useMemo } from 'react';
import { Plus, Settings } from 'lucide-react';
import { CONFIG } from '../config';
import type { Entry, EntryType, ImageVisibilitySettings, SortOption } from '../types';
import { matchesTitleQuery } from '../utils/match';
import { sortEntries } from '../utils/sort';
import { getTypeLabel } from '../utils/summary';
import { BrandIcon } from '../components/BrandIcon';
import { Chips, type ChipOption } from '../components/Chips';
import { EmptyShelfIllustration } from '../components/EmptyShelfIllustration';
import { PageHeader } from '../components/PageHeader';
import {
  EmptySearchState,
  PULL_SEARCH_BAR_HEIGHT,
  PullDownSearchBar,
  useDebouncedValue,
  usePullDownSearch,
} from '../components/PullDownSearchBar';
import { SortControl } from '../components/SortControl';
import { Tile } from '../components/Tile';

const ENTRY_TYPES: readonly EntryType[] = ['movie', 'tv', 'book'];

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
  onLongPressEntry?: (entry: Entry) => void;
  activeMenuEntryId?: string | null;
  onAddNew: () => void;
  onOpenSettings: () => void;
  isSimulatedDate: boolean;
  searchQuery: string;
  onSearchQueryChange: (next: string) => void;
  registerSearchClear?: (clearFn: () => void) => void;
  initialScrollTop?: number;
  onScrollTopChange?: (scrollTop: number) => void;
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
  onLongPressEntry,
  activeMenuEntryId = null,
  onAddNew,
  onOpenSettings,
  isSimulatedDate,
  searchQuery,
  onSearchQueryChange,
  registerSearchClear,
  initialScrollTop,
  onScrollTopChange,
}: ThisYearPageProps) {
  const debouncedQuery = useDebouncedValue(searchQuery, 150);
  const isSearchActive = debouncedQuery.trim().length > 0;

  const search = usePullDownSearch({
    query: searchQuery,
    onQueryChange: onSearchQueryChange,
    resetToken: 'current',
    initialScrollTop,
    onScrollTopChange,
  });

  useEffect(() => {
    registerSearchClear?.(search.clearAndHide);
  }, [registerSearchClear, search.clearAndHide]);

  const countsByType = useMemo(() => {
    const counts: Record<EntryType, number> = { movie: 0, tv: 0, book: 0 };
    for (const entry of entries) {
      if (!isSearchActive || matchesTitleQuery(entry.title, debouncedQuery)) {
        counts[entry.type] += 1;
      }
    }
    return counts;
  }, [entries, debouncedQuery, isSearchActive]);

  const totalMatches = countsByType.movie + countsByType.tv + countsByType.book;

  const typeOptions = useMemo<readonly ChipOption<EntryType>[]>(() => {
    return [
      { value: 'movie', label: 'Movies', badge: isSearchActive ? countsByType.movie : undefined },
      { value: 'tv', label: 'TV Series', badge: isSearchActive ? countsByType.tv : undefined },
      { value: 'book', label: 'Books', badge: isSearchActive ? countsByType.book : undefined },
    ];
  }, [countsByType, isSearchActive]);

  const filtered = useMemo(() => {
    return entries.filter((entry) => {
      if (entry.type !== selectedType) return false;
      if (!isSearchActive) return true;
      return matchesTitleQuery(entry.title, debouncedQuery);
    });
  }, [entries, selectedType, isSearchActive, debouncedQuery]);

  const sorted = useMemo(() => sortEntries(filtered, sortOption), [filtered, sortOption]);

  const otherCategoriesWithMatches = useMemo(() => {
    if (!isSearchActive || countsByType[selectedType] > 0) return [];
    return ENTRY_TYPES.filter((type) => type !== selectedType && countsByType[type] > 0);
  }, [isSearchActive, countsByType, selectedType]);

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col">
      {/* Pinned top bar: brand + year + settings gear, type chips, and sort/count row */}
      <PageHeader
        scrolled={!search.isSticky && search.hasScrolled}
        className="px-4 pt-3 pb-2.5"
      >
        <div className="flex items-center justify-between gap-2 pb-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <BrandIcon className="h-7 w-7 shrink-0" />
            <h1 className="font-display truncate text-[24px] font-semibold leading-tight tracking-tight text-ink dark:text-ink-dark">
              {CONFIG.APP_NAME}
            </h1>
            <span
              className="shrink-0 whitespace-nowrap pt-0.5 text-[20px] font-medium leading-none tabular-nums text-ink-muted dark:text-ink-muted-dark"
              title={isSimulatedDate ? 'Simulated year active' : undefined}
            >
              {currentYear}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            className="row-interactive flex shrink-0 items-center justify-center rounded-full text-ink-muted active:scale-95 dark:text-ink-muted-dark"
            style={{
              width: 'var(--top-bar-settings-size)',
              height: 'var(--top-bar-settings-size)',
              marginRight: 'calc(env(safe-area-inset-right, 0px) - 0.5rem)',
            }}
          >
            <Settings
              style={{
                width: 'var(--top-bar-settings-icon-size)',
                height: 'var(--top-bar-settings-icon-size)',
              }}
              strokeWidth={1.85}
              aria-hidden="true"
            />
          </button>
        </div>

        {/* Segmented type chips */}
        <Chips
          options={typeOptions}
          value={selectedType}
          onChange={onSelectType}
          ariaLabel="Filter by category"
          size="lg"
        />

        {/* Sort & count row */}
        <div className="mt-2 flex items-center justify-between px-0.5">
          <span className="text-[13px] font-medium tabular-nums text-ink-muted dark:text-ink-muted-dark">
            {filtered.length}{' '}
            {isSearchActive
              ? filtered.length === 1
                ? 'match'
                : 'matches'
              : filtered.length === 1
                ? 'entry'
                : 'entries'}
          </span>
          <SortControl value={sortOption} onChange={onSortChange} />
        </div>
      </PageHeader>

      {/* Scrollable grid area below pinned header */}
      <div
        ref={search.scrollRef}
        onScroll={search.onScroll}
        className="scroll-with-pinned-header min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4"
      >
        <div
          className="flex flex-col"
          style={{ minHeight: `calc(100% + ${PULL_SEARCH_BAR_HEIGHT}px)` }}
        >
          <PullDownSearchBar
            query={searchQuery}
            onQueryChange={onSearchQueryChange}
            placeholder={`Search ${currentYear} titles…`}
            ariaLabel={`Search ${currentYear} titles`}
            controller={search}
          />

          <div className="flex flex-1 flex-col pt-1">
            {isSearchActive && totalMatches === 0 ? (
              <EmptySearchState query={debouncedQuery} />
            ) : isSearchActive && otherCategoriesWithMatches.length > 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-6 py-14 text-center">
                <p className="text-[15px] leading-[1.55] text-ink-muted dark:text-ink-muted-dark">
                  No matches in {getTypeLabel(selectedType, true)},{' '}
                  {otherCategoriesWithMatches.map((type, idx) => {
                    const count = countsByType[type];
                    const label = getTypeLabel(type, true);
                    return (
                      <span key={type}>
                        {idx > 0 && (idx === otherCategoriesWithMatches.length - 1 ? ' and ' : ', ')}
                        <button
                          type="button"
                          onClick={() => onSelectType(type)}
                          className="font-semibold text-accent underline decoration-accent/40 underline-offset-2 transition-colors hover:text-accent-hover dark:text-accent-dark dark:decoration-accent-dark/40"
                        >
                          {count} in {label}
                        </button>
                      </span>
                    );
                  })}
                </p>
              </div>
            ) : sorted.length === 0 ? (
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
                    onLongPress={onLongPressEntry}
                    menuOpen={activeMenuEntryId === entry.id}
                    showYear
                    hideImage={!imageVisibility[entry.type]}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Un-collapsible bottom spacer so the last row clears the FAB and bottom bar */}
          <div
            aria-hidden="true"
            className="shrink-0"
            style={{ height: 'var(--scroll-bottom-clearance)' }}
          />
        </div>
      </div>

      {/* Floating Action Button positioned above the non-overlapping bottom bar */}
      <div
        className="pointer-events-none absolute right-0 left-0 z-20 flex w-full justify-end px-4"
        style={{ bottom: 'var(--fab-gap)' }}
      >
        <button
          type="button"
          onClick={onAddNew}
          aria-label="Add new entry"
          className="pointer-events-auto flex items-center justify-center rounded-[18px] bg-accent text-white shadow-[0_6px_20px_rgba(58,102,96,0.35)] transition-transform duration-150 hover:bg-accent-hover active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:bg-accent-dark dark:text-[#121C1A] dark:shadow-[0_6px_22px_rgba(0,0,0,0.45)]"
          style={{ width: 'var(--fab-height)', height: 'var(--fab-height)' }}
        >
          <Plus className="h-6 w-6" strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
