import { CONFIG } from '../config';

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
  chi: 'Chinese',
  zho: 'Chinese',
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
  zh: 'Chinese',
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

  // Already a full language name (e.g. "English" or "Japanese")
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

export function formatRuntime(minutes?: number): string {
  if (!minutes || minutes <= 0 || !Number.isFinite(minutes)) {
    return 'Not available';
  }
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function formatLanguages(languages?: string[]): string {
  if (!languages || languages.length === 0) {
    return 'Not available';
  }
  const cleaned = dedupeLanguages(languages);
  if (cleaned.length === 0) return 'Not available';
  return cleaned.join(', ');
}

export function normalizePosterUrl(url?: string): string | undefined {
  if (!url) return undefined;
  let trimmed = url.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith('http://')) {
    trimmed = `https://${trimmed.slice('http://'.length)}`;
  }

  // TMDB relative poster path safety net
  if (trimmed.startsWith('/')) {
    return `${CONFIG.TMDB_IMAGE_BASE_URL}${trimmed}`;
  }

  // Open Library covers should always include default=false so missing covers return 404
  if (trimmed.includes('covers.openlibrary.org/b/id/') && !trimmed.includes('default=false')) {
    trimmed += trimmed.includes('?') ? '&default=false' : '?default=false';
  }

  return trimmed;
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
