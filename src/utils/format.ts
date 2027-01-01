export const COMMON_WORLD_LANGUAGES: readonly string[] = [
  'English',
  'Hindi',
  'Bengali',
  'Tamil',
  'Telugu',
  'Malayalam',
  'Kannada',
  'Marathi',
  'Spanish',
  'French',
  'German',
  'Japanese',
  'Korean',
  'Mandarin',
  'Italian',
  'Portuguese',
  'Russian',
  'Arabic',
  'Gujarati',
  'Punjabi',
  'Urdu',
  'Cantonese',
  'Dutch',
  'Swedish',
  'Norwegian',
  'Danish',
  'Finnish',
  'Polish',
  'Turkish',
  'Greek',
  'Hebrew',
  'Persian',
  'Thai',
  'Vietnamese',
  'Indonesian',
  'Czech',
  'Hungarian',
  'Romanian',
  'Ukrainian',
];

const LANGUAGE_CODE_MAP: Record<string, string> = {
  // Open Library 3-letter ISO 639-2 / 639-3 codes
  eng: 'English',
  fre: 'French',
  fra: 'French',
  spa: 'Spanish',
  ger: 'German',
  deu: 'German',
  ita: 'Italian',
  por: 'Portuguese',
  rus: 'Russian',
  jpn: 'Japanese',
  chi: 'Mandarin',
  zho: 'Mandarin',
  cmn: 'Mandarin',
  yue: 'Cantonese',
  kor: 'Korean',
  hin: 'Hindi',
  mar: 'Marathi',
  ben: 'Bengali',
  tam: 'Tamil',
  tel: 'Telugu',
  mal: 'Malayalam',
  kan: 'Kannada',
  guj: 'Gujarati',
  pan: 'Punjabi',
  urd: 'Urdu',
  ara: 'Arabic',
  tur: 'Turkish',
  pol: 'Polish',
  dut: 'Dutch',
  nld: 'Dutch',
  swe: 'Swedish',
  nor: 'Norwegian',
  dan: 'Danish',
  fin: 'Finnish',
  gre: 'Greek',
  ell: 'Greek',
  heb: 'Hebrew',
  per: 'Persian',
  fas: 'Persian',
  tha: 'Thai',
  vie: 'Vietnamese',
  ind: 'Indonesian',
  ces: 'Czech',
  cze: 'Czech',
  hun: 'Hungarian',
  rum: 'Romanian',
  ron: 'Romanian',
  ukr: 'Ukrainian',
  lat: 'Latin',

  // Common 2-letter ISO 639-1 codes
  en: 'English',
  fr: 'French',
  es: 'Spanish',
  de: 'German',
  it: 'Italian',
  pt: 'Portuguese',
  ru: 'Russian',
  ja: 'Japanese',
  zh: 'Mandarin',
  ko: 'Korean',
  hi: 'Hindi',
  mr: 'Marathi',
  bn: 'Bengali',
  ta: 'Tamil',
  te: 'Telugu',
  ml: 'Malayalam',
  kn: 'Kannada',
  gu: 'Gujarati',
  pa: 'Punjabi',
  ur: 'Urdu',
  ar: 'Arabic',
  tr: 'Turkish',
  pl: 'Polish',
  nl: 'Dutch',
  sv: 'Swedish',
  no: 'Norwegian',
  da: 'Danish',
  fi: 'Finnish',
  el: 'Greek',
  he: 'Hebrew',
  fa: 'Persian',
  th: 'Thai',
  vi: 'Vietnamese',
  id: 'Indonesian',
  cs: 'Czech',
  hu: 'Hungarian',
  ro: 'Romanian',
  uk: 'Ukrainian',
  la: 'Latin',
};

let displayNamesInstance: Intl.DisplayNames | null | undefined;

function getDisplayNames(): Intl.DisplayNames | null {
  if (displayNamesInstance !== undefined) return displayNamesInstance;
  try {
    displayNamesInstance = new Intl.DisplayNames(['en'], { type: 'language' });
  } catch {
    displayNamesInstance = null;
  }
  return displayNamesInstance;
}

export function resolveLanguageName(codeOrName: string): string {
  const trimmed = codeOrName.trim();
  if (!trimmed) return '';

  if (trimmed.length > 3) {
    return trimmed;
  }

  const lower = trimmed.toLowerCase();
  const mapped = LANGUAGE_CODE_MAP[lower];
  if (mapped) return mapped;

  const displayNames = getDisplayNames();
  if (displayNames) {
    try {
      const resolved = displayNames.of(lower);
      if (resolved && resolved.toLowerCase() !== lower) {
        return resolved;
      }
    } catch {
      // Ignore unknown code
    }
  }

  return trimmed.toUpperCase();
}

export function dedupeLanguages(names: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of names) {
    const resolved = resolveLanguageName(raw);
    if (!resolved) continue;
    const key = resolved.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(resolved);
  }
  return result;
}

export function formatRuntime(minutes?: number): string | undefined {
  if (!minutes || minutes <= 0 || !Number.isFinite(minutes)) {
    return undefined;
  }
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function formatLanguages(languages?: string[]): string | undefined {
  if (!languages || languages.length === 0) {
    return undefined;
  }
  const cleaned = dedupeLanguages(languages);
  if (cleaned.length === 0) return undefined;
  return cleaned.join(', ');
}

export function formatCompactNumber(value?: number | string): string | undefined {
  if (value === undefined || value === null) return undefined;
  const numeric =
    typeof value === 'number'
      ? value
      : Number(String(value).replace(/,/g, '').trim());
  if (!Number.isFinite(numeric) || numeric <= 0) return undefined;

  if (numeric >= 1_000_000) {
    const scaled = numeric / 1_000_000;
    return `${scaled >= 10 ? scaled.toFixed(0) : scaled.toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (numeric >= 1_000) {
    const scaled = numeric / 1_000;
    return `${scaled >= 10 ? scaled.toFixed(0) : scaled.toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(Math.round(numeric));
}

export function formatImdbRatingText(rating?: string, votes?: string): string | undefined {
  const cleanRating = rating?.trim();
  if (!cleanRating || cleanRating.toUpperCase() === 'N/A') return undefined;
  const compactVotes = formatCompactNumber(votes);
  return compactVotes
    ? `${cleanRating} / 10 · ${compactVotes} votes`
    : `${cleanRating} / 10`;
}

export function formatOpenLibraryRatingText(
  rating?: number,
  count?: number
): string | undefined {
  if (typeof rating !== 'number' || !Number.isFinite(rating) || rating <= 0) {
    return undefined;
  }
  const formattedRating = rating.toFixed(1);
  const compactCount = formatCompactNumber(count);
  return compactCount
    ? `${formattedRating} / 5 · ${compactCount} ${count === 1 ? 'rating' : 'ratings'}`
    : `${formattedRating} / 5`;
}

/**
 * Formats OMDb year strings for TV series cleanly:
 * - "2008–2013" or "2008-2013" -> "2008–2013"
 * - "2008–" or "2008-" -> "2008–"
 * - "2024" -> "2024"
 */
export function formatYearDisplay(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toUpperCase() === 'N/A') return undefined;
  const rangeMatch = /^(\d{4})\s*[-–—]\s*(\d{4})?$/.exec(trimmed);
  if (rangeMatch) {
    const start = rangeMatch[1];
    const end = rangeMatch[2];
    return end ? `${start}–${end}` : `${start}–`;
  }
  const singleMatch = /(\d{4})/.exec(trimmed);
  return singleMatch ? singleMatch[1] : trimmed;
}

export function isLegacyBlockedPosterUrl(url?: string): boolean {
  if (!url) return false;
  return url.toLowerCase().includes('image.tmdb.org');
}

export function normalizePosterUrl(url?: string): string | undefined {
  if (!url) return undefined;
  let trimmed = url.trim();
  if (!trimmed || trimmed.toUpperCase() === 'N/A') return undefined;

  // Never serve relative or legacy blocked poster URLs
  if (trimmed.startsWith('/') || isLegacyBlockedPosterUrl(trimmed)) {
    return undefined;
  }

  if (trimmed.startsWith('http://')) {
    trimmed = `https://${trimmed.slice('http://'.length)}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== 'https:') {
    return undefined;
  }

  // Open Library covers should always include default=false so missing covers return 404
  if (
    parsed.hostname.toLowerCase() === 'covers.openlibrary.org' &&
    /^\/b\/(id|olid|isbn)\//i.test(parsed.pathname) &&
    parsed.searchParams.get('default') !== 'false'
  ) {
    parsed.searchParams.set('default', 'false');
    return parsed.toString();
  }

  return parsed.toString();
}

/**
 * If an OMDb poster URL uses _SX300, returns a higher-resolution _SX900 variant.
 */
export function getHighResOmdbPosterUrl(url?: string): string | undefined {
  const normalized = normalizePosterUrl(url);
  if (!normalized) return undefined;
  if (!normalized.includes('_SX300')) return undefined;
  return normalized.replace('_SX300', '_SX900');
}

/**
 * Collapses sorted season numbers into readable ranges:
 * [1, 2, 3] -> "Seasons 1–3"
 * [1, 2, 4, 5] -> "Seasons 1–2, 4–5"
 * [2] -> "Season 2"
 */
export function formatSeasonRanges(seasons?: number[]): string {
  if (!seasons || seasons.length === 0) {
    return 'None selected';
  }

  const sorted = Array.from(
    new Set(seasons.filter((n) => Number.isInteger(n) && n > 0))
  ).sort((a, b) => a - b);

  if (sorted.length === 0) return 'None selected';
  if (sorted.length === 1) return `Season ${sorted[0]}`;

  const ranges: string[] = [];
  let start = sorted[0];
  let end = sorted[0];

  for (let i = 1; i < sorted.length; i += 1) {
    const num = sorted[i];
    if (num === end + 1) {
      end = num;
    } else {
      ranges.push(start === end ? `${start}` : `${start}–${end}`);
      start = num;
      end = num;
    }
  }
  ranges.push(start === end ? `${start}` : `${start}–${end}`);

  return `Seasons ${ranges.join(', ')}`;
}
