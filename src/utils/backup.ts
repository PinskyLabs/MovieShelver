import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type {
  BackupPayload,
  BackupSettings,
  Entry,
  EntrySource,
  EntryType,
  LinkState,
  WishlistItem,
  YearNote,
} from '../types';
import { DEFAULT_WISHLIST_PRIORITY_ID } from '../config';
import { normalizeImageVisibility } from '../hooks/useImageVisibility';
import { normalizeShowWishlistCount } from '../hooks/useShowWishlistCount';
import { toLocalISODate } from './date';
import { dedupeLanguages, isLegacyBlockedPosterUrl, normalizePosterUrl } from './format';
import { normalizeTitle } from './match';

export async function exportBackupFile(payload: BackupPayload): Promise<'shared' | 'downloaded'> {
  const json = JSON.stringify(payload, null, 2);
  const fileName = `movieshelver-backup-${toLocalISODate(new Date())}.json`;

  if (Capacitor.isNativePlatform()) {
    const writeResult = await Filesystem.writeFile({
      path: fileName,
      data: json,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });

    await Share.share({
      title: 'MovieShelver Backup',
      text: 'Your MovieShelver JSON backup file.',
      url: writeResult.uri,
      dialogTitle: 'Export MovieShelver Backup',
    });

    return 'shared';
  }

  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return 'downloaded';
}

const VALID_TYPES = new Set<EntryType>(['movie', 'tv', 'book']);

function isValidEntry(value: unknown): value is Entry {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== 'string' || !item.id.trim()) return false;
  if (typeof item.type !== 'string' || !VALID_TYPES.has(item.type as EntryType)) return false;
  if (typeof item.title !== 'string' || !item.title.trim()) return false;
  if (typeof item.rating !== 'number' || item.rating < 1 || item.rating > 5) return false;
  if (typeof item.consumedAt !== 'string' || !item.consumedAt.trim()) return false;
  return true;
}

function toPositiveInt(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  return Math.round(value);
}

function toPositiveNumber(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  return value;
}

function toNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function toStringArray(value: unknown, limit?: number): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const cleaned = value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);
  if (cleaned.length === 0) return undefined;
  return limit ? cleaned.slice(0, limit) : cleaned;
}

function normalizeSeasons(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const cleaned = Array.from(
    new Set(
      value
        .filter((item): item is number => typeof item === 'number' && Number.isFinite(item))
        .map((n) => Math.round(n))
        .filter((n) => n > 0)
    )
  ).sort((a, b) => a - b);
  return cleaned.length > 0 ? cleaned : undefined;
}

function normalizeImdbId(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (/^tt\d+$/i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('omdb-')) {
    const id = trimmed.slice('omdb-'.length).trim();
    if (/^tt\d+$/i.test(id)) return id;
  }
  return undefined;
}

const VALID_LINK_STATES = new Set<LinkState>(['picked', 'manual', 'auto', 'unresolved', 'none']);

function normalizeLinkState(value: unknown): LinkState | undefined {
  if (typeof value !== 'string') return undefined;
  return VALID_LINK_STATES.has(value as LinkState) ? (value as LinkState) : undefined;
}

function normalizeEntry(raw: Entry): Entry {
  const now = new Date().toISOString();
  const rawSource = String((raw as unknown as Record<string, unknown>).source ?? 'manual');
  const rawPoster = typeof raw.posterUrl === 'string' ? raw.posterUrl : undefined;
  const hadLegacyPoster = isLegacyBlockedPosterUrl(rawPoster);
  let imdbId = normalizeImdbId(raw.imdbId) ?? normalizeImdbId(raw.externalId);
  let source: EntrySource = 'manual';
  let externalId = typeof raw.externalId === 'string' ? raw.externalId.trim() : '';
  let needsRefresh = Boolean(raw.needsRefresh);

  if (rawSource === 'openlibrary') {
    source = 'openlibrary';
  } else if (rawSource === 'omdb') {
    source = 'omdb';
    if (imdbId) {
      externalId = imdbId;
    } else if (hadLegacyPoster) {
      needsRefresh = true;
    }
  } else if (raw.type !== 'book' && (rawSource !== 'manual' || hadLegacyPoster)) {
    // Migrate any legacy non-OMDb movie/TV backup record to OMDb safely
    source = 'omdb';
    if (imdbId) {
      externalId = imdbId;
      if (hadLegacyPoster) needsRefresh = true;
    } else {
      externalId = '';
      needsRefresh = true;
    }
  } else {
    source = 'manual';
    if (imdbId) {
      externalId = imdbId;
    }
  }

  const rawLanguages = toStringArray(raw.languages);
  const languages = rawLanguages ? dedupeLanguages(rawLanguages) : undefined;

  return {
    id: raw.id.trim(),
    type: raw.type,
    title: raw.title.trim(),
    titleKey: toNonEmptyString(raw.titleKey) ?? normalizeTitle(raw.title),
    posterUrl: normalizePosterUrl(rawPoster),
    externalId,
    source,
    linkState: normalizeLinkState(raw.linkState),
    metaTitle: toNonEmptyString(raw.metaTitle),
    isSample: raw.isSample === true ? true : undefined,
    releaseYear: toNonEmptyString(raw.releaseYear),
    creator: toNonEmptyString(raw.creator),
    rating: Math.min(5, Math.max(1, Math.round(raw.rating))),
    rewatchable: Boolean(raw.rewatchable),
    remarks: typeof raw.remarks === 'string' ? raw.remarks : '',
    consumedAt: raw.consumedAt.slice(0, 10),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    needsRefresh: needsRefresh || undefined,
    watchedLanguage: toNonEmptyString(raw.watchedLanguage),
    runtimeMinutes: toPositiveInt(raw.runtimeMinutes),
    totalSeasons: toPositiveInt(raw.totalSeasons),
    totalEpisodes: toPositiveInt(raw.totalEpisodes),
    pageCount: toPositiveInt(raw.pageCount),
    languages: languages && languages.length > 0 ? languages : undefined,
    watchedSeasons: normalizeSeasons(raw.watchedSeasons),
    imdbId,
    plot: toNonEmptyString(raw.plot),
    director: toNonEmptyString(raw.director),
    writers: toStringArray(raw.writers),
    actors: toStringArray(raw.actors),
    genres: toStringArray(raw.genres),
    imdbRating: toNonEmptyString(raw.imdbRating),
    imdbVotes: toNonEmptyString(raw.imdbVotes),
    description: toNonEmptyString(raw.description),
    publisher: toNonEmptyString(raw.publisher),
    isbn: toNonEmptyString(raw.isbn),
    subjects: toStringArray(raw.subjects, 5),
    olRating: toPositiveNumber(raw.olRating),
    olRatingCount: toPositiveInt(raw.olRatingCount),
    authors: toStringArray(raw.authors),
    olWorkKey: toNonEmptyString(raw.olWorkKey),
  };
}

function isValidYearNote(value: unknown): value is YearNote {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.year === 'number' &&
    Number.isInteger(item.year) &&
    item.year >= 1900 &&
    item.year <= 2200 &&
    typeof item.text === 'string'
  );
}

function isValidWishlistItem(value: unknown): value is WishlistItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== 'string' || !item.id.trim()) return false;
  if (typeof item.type !== 'string' || !VALID_TYPES.has(item.type as EntryType)) return false;
  if (typeof item.title !== 'string' || !item.title.trim()) return false;
  if (typeof item.recordedAt !== 'string' || !item.recordedAt.trim()) return false;
  return true;
}

function normalizeWishlistItem(raw: WishlistItem): WishlistItem {
  const now = new Date().toISOString();
  const priority =
    typeof raw.priority === 'string' && raw.priority.trim()
      ? raw.priority.trim()
      : DEFAULT_WISHLIST_PRIORITY_ID;
  const rawSource = String((raw as unknown as Record<string, unknown>).source ?? '');
  const source: EntrySource | undefined =
    rawSource === 'omdb' || rawSource === 'openlibrary' || rawSource === 'manual'
      ? rawSource
      : undefined;
  const rawLanguages = toStringArray(raw.languages);
  const languages = rawLanguages ? dedupeLanguages(rawLanguages) : undefined;
  const imdbId = normalizeImdbId(raw.imdbId) ?? normalizeImdbId(raw.externalId);
  const externalId = toNonEmptyString(raw.externalId);
  const olWorkKey = toNonEmptyString(raw.olWorkKey);
  const rawPoster = typeof raw.posterUrl === 'string' ? raw.posterUrl : undefined;

  return {
    id: raw.id.trim(),
    type: raw.type,
    title: raw.title.trim(),
    titleKey: toNonEmptyString(raw.titleKey) ?? normalizeTitle(raw.title),
    priority,
    recordedAt: raw.recordedAt.slice(0, 10),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    source: source ?? (imdbId ? 'omdb' : olWorkKey ? 'openlibrary' : undefined),
    linkState: normalizeLinkState(raw.linkState),
    metaTitle: toNonEmptyString(raw.metaTitle),
    isSample: raw.isSample === true ? true : undefined,
    externalId: externalId ?? (imdbId ? imdbId : olWorkKey ? `ol-${olWorkKey}` : undefined),
    posterUrl: normalizePosterUrl(rawPoster),
    releaseYear: toNonEmptyString(raw.releaseYear),
    creator: toNonEmptyString(raw.creator),
    runtimeMinutes: toPositiveInt(raw.runtimeMinutes),
    totalSeasons: toPositiveInt(raw.totalSeasons),
    totalEpisodes: toPositiveInt(raw.totalEpisodes),
    pageCount: toPositiveInt(raw.pageCount),
    languages: languages && languages.length > 0 ? languages : undefined,
    imdbId,
    plot: toNonEmptyString(raw.plot),
    director: toNonEmptyString(raw.director),
    writers: toStringArray(raw.writers),
    actors: toStringArray(raw.actors),
    genres: toStringArray(raw.genres),
    imdbRating: toNonEmptyString(raw.imdbRating),
    imdbVotes: toNonEmptyString(raw.imdbVotes),
    description: toNonEmptyString(raw.description),
    publisher: toNonEmptyString(raw.publisher),
    isbn: toNonEmptyString(raw.isbn),
    coverId: toPositiveInt(raw.coverId),
    coverEditionKey: toNonEmptyString(raw.coverEditionKey),
    subjects: toStringArray(raw.subjects, 5),
    olRating: toPositiveNumber(raw.olRating),
    olRatingCount: toPositiveInt(raw.olRatingCount),
    authors: toStringArray(raw.authors),
    olWorkKey,
  };
}

export function parseBackupFile(rawText: string): BackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('This file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file format is invalid.');
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.entries)) {
    throw new Error('Backup file is missing the entries list.');
  }

  const entries = obj.entries.filter(isValidEntry).map(normalizeEntry);
  const yearNotes = Array.isArray(obj.yearNotes)
    ? obj.yearNotes
        .filter(isValidYearNote)
        .map((n) => ({ year: n.year, text: n.text.trim() }))
        .filter((n) => n.text.length > 0)
    : [];
  const wishlist = Array.isArray(obj.wishlist)
    ? obj.wishlist.filter(isValidWishlistItem).map(normalizeWishlistItem)
    : [];

  const rawSettings = obj.settings;
  let settings: BackupSettings | undefined;
  if (rawSettings && typeof rawSettings === 'object') {
    const settingsObj = rawSettings as Record<string, unknown>;
    settings = {
      imageVisibility: normalizeImageVisibility(settingsObj.imageVisibility),
      showWishlistCount: normalizeShowWishlistCount(settingsObj.showWishlistCount),
    };
  }

  return {
    app: 'MovieShelver',
    version: typeof obj.version === 'number' ? obj.version : 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    entries,
    yearNotes,
    wishlist,
    settings,
  };
}
