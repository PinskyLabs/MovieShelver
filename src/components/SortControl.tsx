import { ArrowDownWideNarrow } from 'lucide-react';
import type { SortOption } from '../types';

interface SortControlProps {
  value: SortOption;
  onChange: (value: SortOption) => void;
}

export function SortControl({ value, onChange }: SortControlProps) {
  return (
    <label className="relative inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-[13px] font-medium text-ink-muted transition-colors hover:text-ink dark:text-ink-muted-dark dark:hover:text-ink-dark">
      <ArrowDownWideNarrow className="h-4 w-4 shrink-0" aria-hidden="true" />
      <select
        aria-label="Sort entries"
        value={value}
        onChange={(event) => onChange(event.target.value as SortOption)}
        className="cursor-pointer appearance-none bg-transparent pr-1 text-[13px] font-medium text-ink-muted focus:outline-none dark:text-ink-muted-dark"
      >
        <option value="recent" className="bg-surface text-ink dark:bg-surface-dark dark:text-ink-dark">
          Recently added
        </option>
        <option value="rating" className="bg-surface text-ink dark:bg-surface-dark dark:text-ink-dark">
          Highest rated
        </option>
        <option value="alpha" className="bg-surface text-ink dark:bg-surface-dark dark:text-ink-dark">
          A–Z
        </option>
      </select>
    </label>
  );
}
