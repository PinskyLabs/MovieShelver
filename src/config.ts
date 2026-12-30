export const CONFIG = {
  APP_NAME: 'MovieShelver',
  APP_VERSION: '1.0.0',

  // TMDB API key (read from .env file as VITE_TMDB_API_KEY)
  TMDB_API_KEY: (import.meta.env.VITE_TMDB_API_KEY as string | undefined)?.trim() ?? '',
  TMDB_BASE_URL: 'https://api.themoviedb.org/3',
  TMDB_IMAGE_BASE_URL: 'https://image.tmdb.org/t/p/w342',

  // Open Library API
  OPEN_LIBRARY_SEARCH_URL: 'https://openlibrary.org/search.json',
  OPEN_LIBRARY_COVER_URL: 'https://covers.openlibrary.org/b/id',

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
} as const;
