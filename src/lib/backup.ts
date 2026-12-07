import Dexie, { type EntityTable } from 'dexie';
import { db } from './db';
import { setSetting } from './settings';

const VERSION = 1;
/** Fixed name so saving to the same Files folder replaces the previous backup. */
export const BACKUP_FILENAME = 'TedsGym-backup.json';

interface BackupData {
  app: 'teds-gym';
  version: number;
  exportedAt: string;
  exercises: unknown[];
  workouts: unknown[];
  sets: unknown[];
  settings: unknown[];
}

// Settings that belong to this device and shouldn't travel in backups.
const LOCAL_ONLY = new Set(['youtubeApiKey', 'lastBackupAt', 'backupSnoozeUntil']);

export async function backupData(): Promise<BackupData> {
  return {
    app: 'teds-gym',
    version: VERSION,
    exportedAt: new Date().toISOString(),
    exercises: await db.exercises.toArray(),
    workouts: await db.workouts.toArray(),
    sets: await db.sets.toArray(),
    settings: (await db.settings.toArray()).filter((s) => !LOCAL_ONLY.has(s.key)),
  };
}

export async function exportBackup(): Promise<Blob> {
  return new Blob([JSON.stringify(await backupData())], { type: 'application/json' });
}

async function restoreData(data: any) {
  if (data?.app !== 'teds-gym' || !Array.isArray(data.exercises)) {
    throw new Error("This doesn't look like a Ted's Gym backup file.");
  }
  await db.transaction('rw', [db.exercises, db.workouts, db.sets, db.settings], async () => {
    await Promise.all([db.exercises.clear(), db.workouts.clear(), db.sets.clear()]);
    await db.exercises.bulkAdd(data.exercises);
    await db.workouts.bulkAdd(data.workouts ?? []);
    await db.sets.bulkAdd(data.sets ?? []);
    if (Array.isArray(data.settings)) await db.settings.bulkPut(data.settings.filter((s: any) => !LOCAL_ONLY.has(s.key)));
  });
  return { exercises: data.exercises.length as number, workouts: (data.workouts?.length ?? 0) as number, sets: (data.sets?.length ?? 0) as number };
}

export async function importBackup(file: File): Promise<{ exercises: number; workouts: number; sets: number }> {
  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error("This doesn't look like a Ted's Gym backup file.");
  }
  await takeSnapshot('Before import'); // so an import can be undone
  const r = await restoreData(data);
  await takeSnapshot('Restored from file');
  return r;
}

/**
 * Save a backup file outside the app. On iPhone this opens the share sheet:
 * "Save to Files" → pick the same folder each time and it replaces the old backup.
 */
export async function saveBackupFile(): Promise<'saved' | 'cancelled'> {
  const file = new File([await exportBackup()], BACKUP_FILENAME, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Ted's Gym backup" });
      await setSetting('lastBackupAt', Date.now());
      return 'saved';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
      // Fall through to a download if sharing failed for another reason.
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = BACKUP_FILENAME;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  await setSetting('lastBackupAt', Date.now());
  return 'saved';
}

// ---------------- Automatic in-app snapshots ----------------
// A separate database with rolling copies of everything. Protects against mistakes
// (deleted workout, bad import). NOTE: deleting the app from the home screen also
// deletes these, which is why the Files backup above still matters.

interface Snapshot {
  id?: number;
  createdAt: number;
  reason: string;
  workouts: number;
  json: string;
}

const snapDb = new Dexie('teds-gym-snapshots') as Dexie & { snapshots: EntityTable<Snapshot, 'id'> };
snapDb.version(1).stores({ snapshots: '++id, createdAt' });

const KEEP = 14;

export async function takeSnapshot(reason: string): Promise<void> {
  const data = await backupData();
  if (!data.workouts.length && !data.sets.length) return; // nothing worth keeping
  await snapDb.snapshots.add({ createdAt: Date.now(), reason, workouts: data.workouts.length, json: JSON.stringify(data) });
  const all = await snapDb.snapshots.reverse().primaryKeys(); // newest first (auto-increment id)
  if (all.length > KEEP) await snapDb.snapshots.bulkDelete(all.slice(KEEP) as number[]);
}

/** Daily snapshot: taken on app start if the newest one is older than ~20 hours. */
export async function autoSnapshot(): Promise<void> {
  const last = await snapDb.snapshots.toCollection().last();
  if (!last || Date.now() - last.createdAt > 20 * 3600000) await takeSnapshot('Daily');
}

export async function listSnapshots(): Promise<Omit<Snapshot, 'json'>[]> {
  const all = await snapDb.snapshots.reverse().toArray();
  return all.map(({ json: _json, ...rest }) => rest);
}

export async function restoreSnapshot(id: number) {
  const snap = await snapDb.snapshots.get(id);
  if (!snap) throw new Error('Snapshot not found.');
  await takeSnapshot('Before restore');
  return restoreData(JSON.parse(snap.json));
}

/** Ask the browser to keep our data even under storage pressure. Returns whether it's protected. */
export async function ensurePersistent(): Promise<boolean | null> {
  if (!navigator.storage?.persisted) return null;
  if (await navigator.storage.persisted()) return true;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
