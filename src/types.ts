export type EntryType = 'movie' | 'tv' | 'book';

export type EntrySource = 'tmdb' | 'openlibrary' | 'manual';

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
}

export interface YearNote {
  year: number;
  text: string;
}

export interface Suggestion {
  externalId: string;
  source: Exclude<EntrySource, 'manual'>;
  title: string;
  posterUrl?: string;
  releaseYear?: string;
  creator?: string;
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
