import type { Entry, SortOption } from '../types';

export function sortEntries(entries: Entry[], sort: SortOption): Entry[] {
  const copy = [...entries];

  switch (sort) {
    case 'recent':
      return copy.sort((a, b) => {
        const byConsumed = b.consumedAt.localeCompare(a.consumedAt);
        if (byConsumed !== 0) return byConsumed;
        return b.createdAt.localeCompare(a.createdAt);
      });

    case 'rating':
      return copy.sort((a, b) => {
        if (b.rating !== a.rating) return b.rating - a.rating;
        const byConsumed = b.consumedAt.localeCompare(a.consumedAt);
        if (byConsumed !== 0) return byConsumed;
        return b.createdAt.localeCompare(a.createdAt);
      });

    case 'alpha':
      return copy.sort((a, b) =>
        a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
      );
  }
}

/**
 * Stack order for Timeline category cards:
 * highest-rated entry first, breaking ties by most recent.
 */
export function sortForPosterStack(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) => {
    if (b.rating !== a.rating) return b.rating - a.rating;
    const byConsumed = b.consumedAt.localeCompare(a.consumedAt);
    if (byConsumed !== 0) return byConsumed;
    return b.createdAt.localeCompare(a.createdAt);
  });
}
