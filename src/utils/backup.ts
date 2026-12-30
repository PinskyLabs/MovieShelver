import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { BackupPayload, Entry, EntrySource, EntryType, YearNote } from '../types';
import { toLocalISODate } from './date';
import { dedupeLanguages, normalizePosterUrl } from './format';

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
const VALID_SOURCES = new Set<EntrySource>(['tmdb', 'omdb', 'tvmaze', 'openlibrary', 'manual']);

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

function normalizeEntry(raw: Entry): Entry {
  const now = new Date().toISOString();
  const source: EntrySource = VALID_SOURCES.has(raw.source) ? raw.source : 'manual';
  const rawLanguages = Array.isArray(raw.languages)
    ? raw.languages.filter((item): item is string => typeof item === 'string')
    : undefined;
  const languages = rawLanguages ? dedupeLanguages(rawLanguages) : undefined;

  return {
    id: raw.id.trim(),
    type: raw.type,
    title: raw.title.trim(),
    posterUrl:
      typeof raw.posterUrl === 'string' && raw.posterUrl.trim()
        ? normalizePosterUrl(raw.posterUrl)
        : undefined,
    externalId: typeof raw.externalId === 'string' ? raw.externalId : '',
    source,
    releaseYear:
      typeof raw.releaseYear === 'string' && raw.releaseYear.trim()
        ? raw.releaseYear.trim()
        : undefined,
    creator:
      typeof raw.creator === 'string' && raw.creator.trim() ? raw.creator.trim() : undefined,
    rating: Math.min(5, Math.max(1, Math.round(raw.rating))),
    rewatchable: Boolean(raw.rewatchable),
    remarks: typeof raw.remarks === 'string' ? raw.remarks : '',
    consumedAt: raw.consumedAt.slice(0, 10),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    runtimeMinutes: toPositiveInt(raw.runtimeMinutes),
    totalSeasons: toPositiveInt(raw.totalSeasons),
    totalEpisodes: toPositiveInt(raw.totalEpisodes),
    pageCount: toPositiveInt(raw.pageCount),
    languages: languages && languages.length > 0 ? languages : undefined,
    watchedSeasons: normalizeSeasons(raw.watchedSeasons),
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

  return {
    app: 'MovieShelver',
    version: typeof obj.version === 'number' ? obj.version : 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    entries,
    yearNotes,
  };
}
