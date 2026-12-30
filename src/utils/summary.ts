import type { EntryType } from '../types';

export function getTypeLabel(type: EntryType, plural = false): string {
  switch (type) {
    case 'movie':
      return plural ? 'Movies' : 'Movie';
    case 'tv':
      return 'TV Series';
    case 'book':
      return plural ? 'Books' : 'Book';
  }
}

export function getRewatchableLabel(type: EntryType, question = false): string {
  if (type === 'book') {
    return question ? 'Re-readable?' : 'Re-readable';
  }
  return question ? 'Rewatchable?' : 'Rewatchable';
}

export function buildAutoYearSummary(
  movies: number,
  tv: number,
  books: number
): string {
  const parts: string[] = [];
  if (movies > 0) {
    parts.push(`${movies} ${movies === 1 ? 'movie' : 'movies'}`);
  }
  if (tv > 0) {
    parts.push(`${tv} ${tv === 1 ? 'series' : 'series'}`);
  }
  if (books > 0) {
    parts.push(`${books} ${books === 1 ? 'book' : 'books'}`);
  }
  if (parts.length === 0) return 'No entries logged';
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts[0]}, ${parts[1]} and ${parts[2]}`;
}
