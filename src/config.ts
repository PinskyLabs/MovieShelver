const rawOmdbKey = (import.meta.env.VITE_OMDB_API_KEY as string | undefined)?.trim() ?? '';
const rawWeb3FormsKey = (import.meta.env.VITE_WEB3FORMS_KEY as string | undefined)?.trim() ?? '';

export const CONFIG = {
  APP_NAME: 'MovieShelver',
  APP_VERSION: '2.0.0',

  // OMDb credential read strictly from import.meta.env.VITE_OMDB_API_KEY
  OMDB_API_KEY: rawOmdbKey,
  OMDB_BASE_URL: 'https://www.omdbapi.com',
  OMDB_MIN_QUERY_LENGTH: 3,

  // Web3Forms feedback credential (public access key, never shown in UI)
  WEB3FORMS_KEY: rawWeb3FormsKey,
  WEB3FORMS_URL: 'https://api.web3forms.com/submit',

  // Open Library API (books, no key needed)
  OPEN_LIBRARY_BASE_URL: 'https://openlibrary.org',
  OPEN_LIBRARY_SEARCH_URL: 'https://openlibrary.org/search.json',
  OPEN_LIBRARY_COVER_URL: 'https://covers.openlibrary.org/b/id',

  // Suggestion search tuning
  SUGGESTION_DEBOUNCE_MS: 300,
  MAX_SUGGESTIONS: 8,
  REQUEST_TIMEOUT_MS: 8000,

  // Background refresh concurrency limit
  BACKGROUND_REFRESH_CONCURRENCY: 2,

  // Share card artwork CORS fallback (web only; Android uses CapacitorHttp)
  USE_IMAGE_PROXY_FALLBACK: true,
  IMAGE_PROXY_BASE_URL: 'https://images.weserv.nl/?url=',

  // Visual theme tokens (kept in sync with src/index.css)
  ACCENT_COLOR: '#3A6660',
  ACCENT_COLOR_DARK: '#6FA8A0',
  BACKGROUND_LIGHT: '#F7F5F0',
  BACKGROUND_DARK: '#141311',
  TAB_WISHLIST_LIGHT: '#D6457F',
  TAB_WISHLIST_DARK: '#F06BA0',
  TAB_TIMELINE_LIGHT: '#C27A12',
  TAB_TIMELINE_DARK: '#F0B24A',

  // Full-screen movie/TV detail hero configuration
  HERO_HEIGHT_RATIO: 0.6,
  HERO_PARALLAX_STRENGTH: 0.35,
  HERO_OVERLAP_RATIO: 0.35,

  // Desktop preview container width
  MAX_APP_WIDTH_PX: 480,

  // Bottom navigation bar & floating action button sizes (in px; synced to CSS vars at startup)
  BOTTOM_BAR_HEIGHT: 84,
  BOTTOM_BAR_ICON_SIZE: 30,
  BOTTOM_BAR_LABEL_SIZE: 14,
  BOTTOM_BAR_GAP: 4,
  BOTTOM_BAR_PILL_WIDTH: 72,
  BOTTOM_BAR_PILL_HEIGHT: 40,
  BOTTOM_BAR_BADGE_SIZE: 22,
  BOTTOM_BAR_BADGE_FONT_SIZE: 13,
  FAB_HEIGHT: 56,
  FAB_GAP_ABOVE_BAR: 16,

  // Home top bar settings button sizes (in px; synced to CSS vars at startup)
  TOP_BAR_SETTINGS_ICON_SIZE: 28,
  TOP_BAR_SETTINGS_BUTTON_SIZE: 52,

  // Gesture timing
  LONG_PRESS_MS: 450,

  // Storage keys
  THEME_STORAGE_KEY: 'movieshelver:theme',
  SIMULATED_DATE_STORAGE_KEY: 'movieshelver:simulatedDate',
  IMAGE_VISIBILITY_STORAGE_KEY: 'movieshelver:imageVisibility',
  SHOW_WISHLIST_COUNT_STORAGE_KEY: 'movieshelver:showWishlistCount',
  SWIPE_TABS_HINT_DISMISSED_STORAGE_KEY: 'movieshelver:swipeTabsHintDismissed',
  FEEDBACK_CONTACT_STORAGE_KEY: 'movieshelver:feedbackContact',
  FEEDBACK_DRAFT_BUG_STORAGE_KEY: 'movieshelver:feedbackDraft:bug',
  FEEDBACK_DRAFT_IDEA_STORAGE_KEY: 'movieshelver:feedbackDraft:idea',
  FEEDBACK_LAST_SENT_STORAGE_KEY: 'movieshelver:feedbackLastSent',
  LINK_RECHECK_DONE_STORAGE_KEY: 'movieshelver:linkRecheckDone:v1',
} as const;

export interface WishlistPriorityConfig {
  id: string;
  label: string;
  color: string;
  darkColor: string;
  sortOrder: number;
}

export const PRIORITIES: readonly WishlistPriorityConfig[] = [
  {
    id: 'urgent',
    label: 'Urgent',
    color: '#C2594E',
    darkColor: '#E58A80',
    sortOrder: 1,
  },
  {
    id: 'soon',
    label: 'Soon',
    color: '#B87A24',
    darkColor: '#E2AF5E',
    sortOrder: 2,
  },
  {
    id: 'hold',
    label: 'Could be held off',
    color: '#4E779A',
    darkColor: '#86B0D4',
    sortOrder: 3,
  },
  {
    id: 'someday',
    label: 'Someday',
    color: '#5F776B',
    darkColor: '#91AC9F',
    sortOrder: 4,
  },
];

export const DEFAULT_WISHLIST_PRIORITY_ID = 'soon';

export function getPriorityConfig(id: string): WishlistPriorityConfig {
  return (
    PRIORITIES.find((p) => p.id === id) ??
    PRIORITIES.find((p) => p.id === DEFAULT_WISHLIST_PRIORITY_ID) ??
    PRIORITIES[0]
  );
}

