export type EntryType = 'movie' | 'tv' | 'book';

export type ProviderId = 'omdb' | 'openlibrary';

export type EntrySource = ProviderId | 'manual';

export type LinkState = 'picked' | 'manual' | 'auto' | 'unresolved' | 'none';

export type SortOption = 'recent' | 'rating' | 'alpha';

export type ThemeMode = 'system' | 'light' | 'dark';

export type TabKey = 'timeline' | 'current' | 'wishlist';

export interface Entry {
  id: string;
  type: EntryType;
  title: string;
  titleKey?: string;
  posterUrl?: string;
  externalId: string; // imdbId for OMDb entries, ol-{workKey} for Open Library
  source: EntrySource;
  linkState?: LinkState;
  metaTitle?: string; // Title of the external record the metadata came from
  isSample?: boolean; // Bundled sample entry (never hits network, placeholder art)
  releaseYear?: string;
  creator?: string;
  rating: number; // 1–5 whole stars
  rewatchable: boolean; // means "re-readable" for books
  remarks: string;
  consumedAt: string; // ISO date YYYY-MM-DD
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp

  // Set by migration when a legacy entry needs OMDb resolution
  needsRefresh?: boolean;

  // User-selected watch/read language
  watchedLanguage?: string;

  // Shared metadata (stored locally for offline viewing)
  runtimeMinutes?: number; // movies (and episode runtime for TV)
  totalSeasons?: number; // tv
  totalEpisodes?: number; // tv
  pageCount?: number; // books
  languages?: string[]; // full language names, original language first
  watchedSeasons?: number[]; // tv: selected season numbers e.g. [1, 2, 3]

  // Movie & TV detail fields (OMDb ?i={imdbID}&plot=full)
  imdbId?: string;
  plot?: string;
  director?: string;
  writers?: string[];
  actors?: string[];
  genres?: string[];
  imdbRating?: string;
  imdbVotes?: string;

  // Book detail fields (Open Library work, editions, ratings)
  description?: string;
  publisher?: string;
  isbn?: string; // first ISBN only
  coverId?: number; // Open Library cover_i
  coverEditionKey?: string; // Open Library cover_edition_key (e.g. OL12345M)
  subjects?: string[]; // top 5
  olRating?: number;
  olRatingCount?: number;
  authors?: string[];
  olWorkKey?: string;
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

  // Movie & TV rich details
  imdbId?: string;
  title?: string;
  metaTitle?: string;
  plot?: string;
  director?: string;
  writers?: string[];
  actors?: string[];
  genres?: string[];
  imdbRating?: string;
  imdbVotes?: string;

  // Book rich details
  description?: string;
  publisher?: string;
  isbn?: string;
  coverId?: number;
  coverEditionKey?: string;
  subjects?: string[];
  olRating?: number;
  olRatingCount?: number;
  authors?: string[];
  olWorkKey?: string;
}

export interface OmdbCacheRecord {
  imdbId: string;
  data: EntryDetails;
  cachedAt: string; // ISO timestamp
}

export interface BookCoverCacheRecord {
  cacheKey: string;
  coverId?: number;
  coverEditionKey?: string;
  isbn?: string;
  olWorkKey?: string;
  posterUrl?: string;
  cachedAt: string; // ISO timestamp
}

export interface BookDetailsCacheRecord {
  workKey: string;
  data: EntryDetails;
  cachedAt: string; // ISO timestamp
}

export interface PosterCacheRecord {
  key: string; // "entry:{id}" or "wishlist:{id}"
  blob: Blob;
  sourceUrl: string;
  savedAt: string; // ISO timestamp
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
  imdbId?: string;
  olWorkKey?: string;
  coverId?: number;
  coverEditionKey?: string;
  isbn?: string;
}

export interface ImageVisibilitySettings {
  movie: boolean;
  tv: boolean;
  book: boolean;
}

export interface BackupSettings {
  imageVisibility?: ImageVisibilitySettings;
  showWishlistCount?: boolean;
}

export interface WishlistItem {
  id: string;
  type: EntryType;
  title: string;
  titleKey?: string;
  priority: string; // matches an id in PRIORITIES (src/config.ts)
  recordedAt: string; // ISO date YYYY-MM-DD
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp

  // Optional linked metadata (mirrors Entry fields)
  source?: EntrySource;
  linkState?: LinkState;
  metaTitle?: string;
  isSample?: boolean;
  externalId?: string;
  posterUrl?: string;
  releaseYear?: string;
  creator?: string;
  runtimeMinutes?: number;
  totalSeasons?: number;
  totalEpisodes?: number;
  pageCount?: number;
  languages?: string[];

  // Movie & TV detail fields (OMDb)
  imdbId?: string;
  plot?: string;
  director?: string;
  writers?: string[];
  actors?: string[];
  genres?: string[];
  imdbRating?: string;
  imdbVotes?: string;

  // Book detail fields (Open Library)
  description?: string;
  publisher?: string;
  isbn?: string;
  coverId?: number;
  coverEditionKey?: string;
  subjects?: string[];
  olRating?: number;
  olRatingCount?: number;
  authors?: string[];
  olWorkKey?: string;
}

export interface BackupPayload {
  app: 'MovieShelver';
  version: number;
  exportedAt: string;
  entries: Entry[];
  yearNotes: YearNote[];
  wishlist?: WishlistItem[];
  settings?: BackupSettings;
}

export interface ImportSummary {
  entriesAdded: number;
  entriesSkipped: number;
  notesImported: number;
  wishlistAdded: number;
  wishlistSkipped: number;
}

export interface ConnectionCheckItem {
  id: string;
  label: string;
  status: 'pass' | 'fail';
  detail: string;
}
