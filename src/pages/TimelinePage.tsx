import { useEffect, useMemo, useState } from 'react';
import { PencilLine } from 'lucide-react';
import type { Entry, EntryType, ImageVisibilitySettings, YearNote } from '../types';
import { getEntryYear } from '../utils/date';
import { matchesTitleQuery } from '../utils/match';
import { buildAutoYearSummary, getTypeLabel } from '../utils/summary';
import { EmptyShelfIllustration } from '../components/EmptyShelfIllustration';
import { PageHeader } from '../components/PageHeader';
import { PosterStack } from '../components/PosterStack';
import {
  EmptySearchState,
  PULL_SEARCH_BAR_HEIGHT,
  PullDownSearchBar,
  useDebouncedValue,
  usePullDownSearch,
} from '../components/PullDownSearchBar';
import { Tile } from '../components/Tile';

interface TimelinePageProps {
  currentYear: number;
  entries: Entry[];
  yearNotes: YearNote[];
  isDark: boolean;
  imageVisibility: ImageVisibilitySettings;
  onSaveYearNote: (year: number, text: string) => Promise<void>;
  onOpenYearCategory: (year: number, type: EntryType) => void;
  onSelectEntry: (entry: Entry) => void;
  onLongPressEntry?: (entry: Entry) => void;
  activeMenuEntryId?: string | null;
  searchQuery: string;
  onSearchQueryChange: (next: string) => void;
  registerSearchClear?: (clearFn: () => void) => void;
  initialScrollTop?: number;
  onScrollTopChange?: (scrollTop: number) => void;
}

interface YearBucket {
  year: number;
  movies: Entry[];
  tv: Entry[];
  books: Entry[];
}

interface SearchYearGroup {
  year: number;
  entries: Entry[];
}

export function TimelinePage({
  currentYear,
  entries,
  yearNotes,
  isDark,
  imageVisibility,
  onSaveYearNote,
  onOpenYearCategory,
  onSelectEntry,
  onLongPressEntry,
  activeMenuEntryId = null,
  searchQuery,
  onSearchQueryChange,
  registerSearchClear,
  initialScrollTop,
  onScrollTopChange,
}: TimelinePageProps) {
  const [editingYear, setEditingYear] = useState<number | null>(null);
  const [draftNote, setDraftNote] = useState<string>('');

  const debouncedQuery = useDebouncedValue(searchQuery, 150);
  const isSearchActive = debouncedQuery.trim().length > 0;

  const search = usePullDownSearch({
    query: searchQuery,
    onQueryChange: onSearchQueryChange,
    resetToken: 'timeline',
    initialScrollTop,
    onScrollTopChange,
  });

  useEffect(() => {
    registerSearchClear?.(search.clearAndHide);
  }, [registerSearchClear, search.clearAndHide]);

  const noteByYear = useMemo(() => {
    const map = new Map<number, string>();
    for (const note of yearNotes) {
      map.set(note.year, note.text);
    }
    return map;
  }, [yearNotes]);

  const pastYears = useMemo<YearBucket[]>(() => {
    const buckets = new Map<number, YearBucket>();
    for (const entry of entries) {
      const year = getEntryYear(entry.consumedAt);
      if (year >= currentYear) continue;

      let bucket = buckets.get(year);
      if (!bucket) {
        bucket = { year, movies: [], tv: [], books: [] };
        buckets.set(year, bucket);
      }

      if (entry.type === 'movie') bucket.movies.push(entry);
      else if (entry.type === 'tv') bucket.tv.push(entry);
      else bucket.books.push(entry);
    }

    return Array.from(buckets.values()).sort((a, b) => b.year - a.year);
  }, [entries, currentYear]);

  const searchGroups = useMemo<SearchYearGroup[]>(() => {
    if (!isSearchActive) return [];
    const grouped = new Map<number, Entry[]>();

    for (const entry of entries) {
      const year = getEntryYear(entry.consumedAt);
      if (year >= currentYear) continue;
      if (!matchesTitleQuery(entry.title, debouncedQuery)) continue;

      const list = grouped.get(year);
      if (list) list.push(entry);
      else grouped.set(year, [entry]);
    }

    return Array.from(grouped.entries())
      .sort(([yearA], [yearB]) => yearB - yearA)
      .map(([year, groupEntries]) => ({
        year,
        entries: [...groupEntries].sort((a, b) => b.consumedAt.localeCompare(a.consumedAt)),
      }));
  }, [entries, currentYear, isSearchActive, debouncedQuery]);

  const startEditingNote = (year: number, existingCustomNote: string) => {
    setEditingYear(year);
    setDraftNote(existingCustomNote);
  };

  const commitNote = async (year: number) => {
    await onSaveYearNote(year, draftNote);
    setEditingYear(null);
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {/* Pinned header: Timeline title and description */}
      <PageHeader
        scrolled={!search.isSticky && search.hasScrolled}
        className="px-4 pt-4 pb-3"
      >
        <h1 className="font-display text-[32px] font-semibold leading-[42px] tracking-tight text-ink dark:text-ink-dark">
          Timeline
        </h1>
        <p className="mt-1 text-[14px] leading-[32px] text-ink-muted dark:text-ink-muted-dark">
          Past years, stacked by your favorites.
        </p>
      </PageHeader>

      {/* Scrollable year cards / search results */}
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
            placeholder="Search past years…"
            ariaLabel="Search past years"
            controller={search}
          />

          <div className="flex flex-1 flex-col pt-2">
            {isSearchActive ? (
              searchGroups.length === 0 ? (
                <EmptySearchState query={debouncedQuery} />
              ) : (
                <div className="flex flex-col gap-7 pb-2">
                  {searchGroups.map((group) => (
                    <section key={group.year} className="flex flex-col gap-3">
                      <div className="flex items-baseline justify-between border-b border-hairline pb-2 dark:border-hairline-dark">
                        <h2 className="font-display text-[26px] font-semibold leading-none tracking-tight tabular-nums text-ink dark:text-ink-dark">
                          {group.year}
                        </h2>
                        <span className="text-[12px] font-medium tabular-nums text-ink-muted dark:text-ink-muted-dark">
                          {group.entries.length}{' '}
                          {group.entries.length === 1 ? 'match' : 'matches'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-x-3.5 gap-y-5">
                        {group.entries.map((entry) => (
                          <Tile
                            key={entry.id}
                            entry={entry}
                            isDark={isDark}
                            onSelect={onSelectEntry}
                            onLongPress={onLongPressEntry}
                            menuOpen={activeMenuEntryId === entry.id}
                            showYear
                            hideImage={!imageVisibility[entry.type]}
                            typeLabel={getTypeLabel(entry.type, false)}
                          />
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              )
            ) : pastYears.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
                <EmptyShelfIllustration className="h-28 w-44" />
                <h2 className="mt-5 font-display text-[19px] font-medium text-ink dark:text-ink-dark">
                  No past years yet
                </h2>
                <p className="mt-2 max-w-[270px] text-[14px] leading-[1.55] text-ink-muted dark:text-ink-muted-dark">
                  Log something with an earlier date, or wait until the year turns, and your
                  timeline will grow here.
                </p>
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-hairline dark:divide-hairline-dark">
                {pastYears.map((bucket) => {
                  const customNote = noteByYear.get(bucket.year) ?? '';
                  const autoSummary = buildAutoYearSummary(
                    bucket.movies.length,
                    bucket.tv.length,
                    bucket.books.length
                  );
                  const isEditingThis = editingYear === bucket.year;

                  return (
                    <section key={bucket.year} className="py-6 first:pt-1">
                      <h2 className="font-display text-[30px] font-semibold leading-none tracking-tight tabular-nums text-ink dark:text-ink-dark">
                        {bucket.year}
                      </h2>

                      {/* Editable one-liner */}
                      <div className="mt-2 mb-4">
                        {isEditingThis ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void commitNote(bucket.year);
                            }}
                            className="flex flex-col gap-2"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={draftNote}
                              onChange={(e) => setDraftNote(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  setEditingYear(null);
                                }
                              }}
                              placeholder={autoSummary}
                              aria-label={`One-line note for ${bucket.year}`}
                              className="min-h-[46px] w-full rounded-xl border border-accent bg-surface px-3.5 text-[14px] text-ink placeholder:text-ink-muted/65 focus:outline-none dark:border-accent-dark dark:bg-surface-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark/55"
                            />
                            <div className="flex items-center justify-between">
                              <span className="text-[12px] text-ink-muted dark:text-ink-muted-dark">
                                Leave empty to use the auto summary
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingYear(null)}
                                  className="min-h-[40px] rounded-xl px-3 text-[13px] font-medium text-ink-muted hover:bg-surface-muted dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  className="min-h-[40px] rounded-xl bg-accent px-3.5 text-[13px] font-semibold text-white dark:bg-accent-dark dark:text-[#121C1A]"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEditingNote(bucket.year, customNote)}
                            className="group row-interactive -mx-2 inline-flex min-h-[40px] max-w-full items-center gap-2 rounded-xl px-2 py-1 text-left text-[14px] leading-[1.45] text-ink-muted hover:text-ink dark:text-ink-muted-dark dark:hover:text-ink-dark"
                            aria-label={`Edit note for ${bucket.year}`}
                          >
                            <span className="break-words">{customNote || autoSummary}</span>
                            <PencilLine
                              className="h-3.5 w-3.5 shrink-0 opacity-45 transition-opacity group-hover:opacity-90"
                              aria-hidden="true"
                            />
                          </button>
                        )}
                      </div>

                      {/* Three category stacks (side-by-side; stacks cleanly if extremely narrow) */}
                      <div className="grid grid-cols-1 gap-3 min-[340px]:grid-cols-3">
                        <PosterStack
                          entries={bucket.movies}
                          type="movie"
                          label="Movies"
                          isDark={isDark}
                          hideImage={!imageVisibility.movie}
                          onClick={() => onOpenYearCategory(bucket.year, 'movie')}
                        />
                        <PosterStack
                          entries={bucket.tv}
                          type="tv"
                          label="TV Series"
                          isDark={isDark}
                          hideImage={!imageVisibility.tv}
                          onClick={() => onOpenYearCategory(bucket.year, 'tv')}
                        />
                        <PosterStack
                          entries={bucket.books}
                          type="book"
                          label="Books"
                          isDark={isDark}
                          hideImage={!imageVisibility.book}
                          onClick={() => onOpenYearCategory(bucket.year, 'book')}
                        />
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </div>

          {/* Un-collapsible bottom spacer so the last year card / search tile clears the bottom bar */}
          <div
            aria-hidden="true"
            className="shrink-0"
            style={{ height: 'var(--scroll-bottom-clearance)' }}
          />
        </div>
      </div>
    </div>
  );
}
