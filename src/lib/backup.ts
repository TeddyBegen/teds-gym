import { db } from './db';

const VERSION = 1;

export async function exportBackup(): Promise<Blob> {
  const data = {
    app: 'teds-gym',
    version: VERSION,
    exportedAt: new Date().toISOString(),
    exercises: await db.exercises.toArray(),
    workouts: await db.workouts.toArray(),
    sets: await db.sets.toArray(),
    // The API key is deliberately left out of backups.
    settings: (await db.settings.toArray()).filter((s) => s.key !== 'youtubeApiKey'),
  };
  return new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
}

export async function importBackup(file: File): Promise<{ exercises: number; workouts: number; sets: number }> {
  const data = JSON.parse(await file.text());
  if (data?.app !== 'teds-gym' || !Array.isArray(data.exercises)) {
    throw new Error("This doesn't look like a Ted's Gym backup file.");
  }
  await db.transaction('rw', [db.exercises, db.workouts, db.sets, db.settings], async () => {
    await Promise.all([db.exercises.clear(), db.workouts.clear(), db.sets.clear()]);
    await db.exercises.bulkAdd(data.exercises);
    await db.workouts.bulkAdd(data.workouts ?? []);
    await db.sets.bulkAdd(data.sets ?? []);
    if (Array.isArray(data.settings)) await db.settings.bulkPut(data.settings);
  });
  return { exercises: data.exercises.length, workouts: data.workouts?.length ?? 0, sets: data.sets?.length ?? 0 };
}
