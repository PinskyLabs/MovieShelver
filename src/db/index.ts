import Dexie, { type Table } from 'dexie';
import type { BackupPayload, Entry, ImportSummary, YearNote } from '../types';

class MovieShelverDB extends Dexie {
  entries!: Table<Entry, string>;
  yearNotes!: Table<YearNote, number>;

  constructor() {
    super('MovieShelverDB');

    this.version(1).stores({
      entries: 'id, type, consumedAt, rating, createdAt, title',
      yearNotes: 'year',
    });

    // Version 2: adds detail metadata fields (runtimeMinutes, totalSeasons,
    // totalEpisodes, pageCount, languages, watchedSeasons) while keeping all
    // existing entries and year notes intact.
    this.version(2)
      .stores({
        entries: 'id, type, consumedAt, rating, createdAt, title, externalId',
        yearNotes: 'year',
      })
      .upgrade(async (tx) => {
        await tx
          .table('entries')
          .toCollection()
          .modify((entry: Record<string, unknown>) => {
            if (typeof entry.externalId !== 'string') {
              entry.externalId = '';
            }
            if (typeof entry.remarks !== 'string') {
              entry.remarks = '';
            }
            if (typeof entry.rewatchable !== 'boolean') {
              entry.rewatchable = false;
            }
            // Leave new optional metadata fields undefined when absent so
            // entries with an externalId lazily fetch details on first open.
            if (entry.languages !== undefined && !Array.isArray(entry.languages)) {
              entry.languages = undefined;
            }
            if (entry.watchedSeasons !== undefined && !Array.isArray(entry.watchedSeasons)) {
              entry.watchedSeasons = undefined;
            }
          });
      });
  }
}

export const db = new MovieShelverDB();

export async function saveEntry(entry: Entry): Promise<void> {
  await db.entries.put(entry);
}

export async function updateEntryFields(
  id: string,
  patch: Partial<Entry>
): Promise<void> {
  await db.entries.update(id, {
    ...patch,
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteEntry(id: string): Promise<void> {
  await db.entries.delete(id);
}

export async function saveYearNote(year: number, text: string): Promise<void> {
  const trimmed = text.trim();
  if (!trimmed) {
    await db.yearNotes.delete(year);
    return;
  }
  await db.yearNotes.put({ year, text: trimmed });
}

export async function exportAllData(): Promise<BackupPayload> {
  const [entries, yearNotes] = await Promise.all([
    db.entries.toArray(),
    db.yearNotes.toArray(),
  ]);

  return {
    app: 'MovieShelver',
    version: 2,
    exportedAt: new Date().toISOString(),
    entries,
    yearNotes,
  };
}

export async function importBackupData(payload: BackupPayload): Promise<ImportSummary> {
  let entriesAdded = 0;
  let entriesSkipped = 0;
  let notesImported = 0;

  await db.transaction('rw', db.entries, db.yearNotes, async () => {
    const existingIds = new Set<string>(await db.entries.toCollection().primaryKeys());

    const toAdd: Entry[] = [];
    for (const entry of payload.entries) {
      if (existingIds.has(entry.id)) {
        entriesSkipped += 1;
        continue;
      }
      existingIds.add(entry.id);
      toAdd.push(entry);
      entriesAdded += 1;
    }

    if (toAdd.length > 0) {
      await db.entries.bulkAdd(toAdd);
    }

    const existingNoteYears = new Set<number>(await db.yearNotes.toCollection().primaryKeys());
    const notesToAdd: YearNote[] = [];
    for (const note of payload.yearNotes) {
      if (existingNoteYears.has(note.year)) {
        continue;
      }
      const trimmed = note.text.trim();
      if (!trimmed) continue;
      existingNoteYears.add(note.year);
      notesToAdd.push({ year: note.year, text: trimmed });
      notesImported += 1;
    }

    if (notesToAdd.length > 0) {
      await db.yearNotes.bulkAdd(notesToAdd);
    }
  });

  return { entriesAdded, entriesSkipped, notesImported };
}

export async function clearAllData(): Promise<void> {
  await db.transaction('rw', db.entries, db.yearNotes, async () => {
    await db.entries.clear();
    await db.yearNotes.clear();
  });
}

export async function addSampleEntries(entries: Entry[]): Promise<number> {
  let added = 0;
  await db.transaction('rw', db.entries, async () => {
    const existingIds = new Set<string>(await db.entries.toCollection().primaryKeys());
    const fresh = entries.filter((item) => !existingIds.has(item.id));
    if (fresh.length > 0) {
      await db.entries.bulkAdd(fresh);
      added = fresh.length;
    }
  });
  return added;
}
