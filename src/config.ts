export type TmdbCredentialType = 'v3' | 'v4' | 'missing';

const rawTmdbKey = (import.meta.env.VITE_TMDB_API_KEY as string | undefined)?.trim() ?? '';
const rawOmdbKey = (import.meta.env.VITE_OMDB_API_KEY as string | undefined)?.trim() ?? '';

export function detectTmdbKeyType(key: string): TmdbCredentialType {
  const trimmed = key.trim();
  if (!trimmed) return 'missing';
  // TMDB v4 Read Access Tokens are JWTs starting with "eyJ"
  if (trimmed.startsWith('eyJ')) return 'v4';
  return 'v3';
}

export function getTmdbKeyTypeLabel(type: TmdbCredentialType): string {
  switch (type) {
    case 'v3':
      return 'v3 key';
    case 'v4':
      return 'v4 token';
    case 'missing':
      return 'missing';
  }
}

export const CONFIG = {
  APP_NAME: 'MovieShelver',
  APP_VERSION: '1.2.0',

  // TMDB credential read strictly from import.meta.env.VITE_TMDB_API_KEY
  TMDB_API_KEY: rawTmdbKey,
  TMDB_KEY_TYPE: detectTmdbKeyType(rawTmdbKey),
  TMDB_BASE_URL: 'https://api.themoviedb.org/3',
  TMDB_IMAGE_BASE_URL: 'https://image.tmdb.org/t/p/w342',

  // OMDb fallback credential (movies) read from import.meta.env.VITE_OMDB_API_KEY
  OMDB_API_KEY: rawOmdbKey,
  OMDB_BASE_URL: 'https://www.omdbapi.com',

  // TVMaze fallback API (TV series, no key needed)
  TVMAZE_BASE_URL: 'https://api.tvmaze.com',

  // Open Library API (books, no key needed)
  OPEN_LIBRARY_BASE_URL: 'https://openlibrary.org',
  OPEN_LIBRARY_SEARCH_URL: 'https://openlibrary.org/search.json',
  OPEN_LIBRARY_COVER_URL: 'https://covers.openlibrary.org/b/id',

  // Provider resilience tuning
  PRIMARY_REQUEST_TIMEOUT_MS: 5000,
  TMDB_FAILURE_THRESHOLD: 2,
  TMDB_BREAKER_COOLDOWN_MS: 10 * 60 * 1000, // 10 minutes

  // Suggestion search tuning
  SUGGESTION_DEBOUNCE_MS: 300,
  MAX_SUGGESTIONS: 8,

  // Visual theme tokens (kept in sync with src/index.css)
  ACCENT_COLOR: '#3A6660',
  ACCENT_COLOR_DARK: '#6FA8A0',
  BACKGROUND_LIGHT: '#F7F5F0',
  BACKGROUND_DARK: '#141311',

  // Desktop preview container width
  MAX_APP_WIDTH_PX: 480,

  // Storage keys
  THEME_STORAGE_KEY: 'movieshelver:theme',
  SIMULATED_DATE_STORAGE_KEY: 'movieshelver:simulatedDate',
  TMDB_BREAKER_STORAGE_KEY: 'movieshelver:tmdbBreaker',
} as const;
