import { useMemo, useState } from 'react';
import { PencilLine } from 'lucide-react';
import type { Entry, EntryType, ImageVisibilitySettings, YearNote } from '../types';
import { getEntryYear } from '../utils/date';
import { buildAutoYearSummary } from '../utils/summary';
import { EmptyShelfIllustration } from '../components/EmptyShelfIllustration';
import { PosterStack } from '../components/PosterStack';

interface TimelinePageProps {
  currentYear: number;
  entries: Entry[];
  yearNotes: YearNote[];
  isDark: boolean;
  imageVisibility: ImageVisibilitySettings;
  onSaveYearNote: (year: number, text: string) => Promise<void>;
  onOpenYearCategory: (year: number, type: EntryType) => void;
}

interface YearBucket {
  year: number;
  movies: Entry[];
  tv: Entry[];
  books: Entry[];
}

export function TimelinePage({
  currentYear,
  entries,
  yearNotes,
  isDark,
  imageVisibility,
  onSaveYearNote,
  onOpenYearCategory,
}: TimelinePageProps) {
  const [editingYear, setEditingYear] = useState<number | null>(null);
  const [draftNote, setDraftNote] = useState<string>('');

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

  const startEditingNote = (year: number, existingCustomNote: string) => {
    setEditingYear(year);
    setDraftNote(existingCustomNote);
  };

  const commitNote = async (year: number) => {
    await onSaveYearNote(year, draftNote);
    setEditingYear(null);
  };

  return (
    <div className="flex min-h-dvh flex-col px-4 pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-safe-nav">
      <header className="pb-5">
        <h1 className="font-display text-[42px] font-semibold leading-[32px] tracking-tight text-ink dark:text-ink-dark">
          Timeline
        </h1>
        <p className="mt-1 text-[14px] leading-[32px] text-ink-muted dark:text-ink-muted-dark">
          Past years, stacked by your favorites.
        </p>
      </header>

      {pastYears.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
          <EmptyShelfIllustration className="h-28 w-44" />
          <h2 className="mt-5 font-display text-[19px] font-medium text-ink dark:text-ink-dark">
            No past years yet
          </h2>
          <p className="mt-2 max-w-[270px] text-[14px] leading-[1.55] text-ink-muted dark:text-ink-muted-dark">
            Log something with an earlier date, or wait until the year turns, and your timeline
            will grow here.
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
                      className="group -mx-2 inline-flex min-h-[40px] max-w-full items-center gap-2 rounded-xl px-2 py-1 text-left text-[14px] leading-[1.45] text-ink-muted transition-colors hover:bg-surface-muted/70 hover:text-ink dark:text-ink-muted-dark dark:hover:bg-surface-muted-dark/60 dark:hover:text-ink-dark"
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
  );
}
