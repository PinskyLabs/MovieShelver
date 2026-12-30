export type EntryType = 'movie' | 'tv' | 'book';

export type ProviderId = 'tmdb' | 'omdb' | 'tvmaze' | 'openlibrary';

export type EntrySource = ProviderId | 'manual';

export type SortOption = 'recent' | 'rating' | 'alpha';

export type ThemeMode = 'system' | 'light' | 'dark';

export type TabKey = 'timeline' | 'current' | 'settings';

export interface Entry {
  id: string;
  type: EntryType;
  title: string;
  posterUrl?: string;
  externalId: string;
  source: EntrySource;
  releaseYear?: string;
  creator?: string;
  rating: number; // 1–5 whole stars
  rewatchable: boolean; // means "re-readable" for books
  remarks: string;
  consumedAt: string; // ISO date YYYY-MM-DD
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp

  // Metadata details (stored locally for offline viewing)
  runtimeMinutes?: number; // movies (and episode runtime for TV if provided)
  totalSeasons?: number; // tv (regular seasons only, excluding Specials)
  totalEpisodes?: number; // tv
  pageCount?: number; // books
  languages?: string[]; // full language names, original language first
  watchedSeasons?: number[]; // tv: selected season numbers e.g. [1, 2, 3]
}

export interface EntryDetails {
  posterUrl?: string;
  releaseYear?: string;
  creator?: string;
  runtimeMinutes?: number;
  totalSeasons?: number;
  totalEpisodes?: number;
  pageCount?: number;
  languages?: string[];
  source?: ProviderId;
  externalId?: string;
}

export interface YearNote {
  year: number;
  text: string;
}

export interface Suggestion {
  externalId: string;
  source: ProviderId;
  title: string;
  posterUrl?: string;
  releaseYear?: string;
  creator?: string;
  runtimeMinutes?: number;
  totalSeasons?: number;
  totalEpisodes?: number;
  pageCount?: number;
  languages?: string[];
}

export interface BackupPayload {
  app: 'MovieShelver';
  version: number;
  exportedAt: string;
  entries: Entry[];
  yearNotes: YearNote[];
}

export interface ImportSummary {
  entriesAdded: number;
  entriesSkipped: number;
  notesImported: number;
}

export interface ConnectionCheckItem {
  id: string;
  label: string;
  status: 'pass' | 'fail';
  detail: string;
}
