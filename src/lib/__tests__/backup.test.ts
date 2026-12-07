import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db';
import { autoSnapshot, backupData, importBackup, listSnapshots, restoreSnapshot, takeSnapshot } from '../backup';
import { addExerciseToWorkout, deleteWorkout, finishWorkout, startWorkout } from '../workout';

async function logOne() {
  const bench = (await db.exercises.where('name').equals('Bench Press').first())!;
  const wid = await startWorkout();
  await addExerciseToWorkout(wid, bench.id);
  const [s] = await db.sets.where('workoutId').equals(wid).toArray();
  await db.sets.update(s.id, { weight: 80, reps: 8, done: true });
  await finishWorkout(wid);
  return wid;
}

describe('backups & snapshots', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('finishing a workout takes a snapshot that can undo a deletion', async () => {
    const wid = await logOne();
    expect((await listSnapshots())[0].reason).toBe('Workout finished');
    await deleteWorkout(wid);
    expect(await db.workouts.count()).toBe(0);
    const snaps = await listSnapshots();
    expect(snaps[0].reason).toBe('Before deleting a workout');
    await restoreSnapshot(snaps[0].id!);
    expect(await db.workouts.get(wid)).toBeTruthy();
    // Restoring over existing data snapshots it first, so a restore can be undone too.
    await restoreSnapshot(snaps[0].id!);
    expect((await listSnapshots())[0].reason).toBe('Before restore');
  });

  it('round-trips a backup file and keeps the API key out of it', async () => {
    await db.settings.put({ key: 'youtubeApiKey', value: 'SECRET' });
    await logOne();
    const data = await backupData();
    expect(JSON.stringify(data)).not.toContain('SECRET');
    const file = new File([JSON.stringify(data)], 'b.json');
    await db.workouts.clear();
    const r = await importBackup(file);
    expect(r.workouts).toBe(1);
    expect(await db.workouts.count()).toBe(1);
    expect((await db.settings.get('youtubeApiKey'))?.value).toBe('SECRET'); // device setting untouched
  });

  it('rejects files that are not backups', async () => {
    await expect(importBackup(new File(['{"hello":1}'], 'x.json'))).rejects.toThrow(/backup/);
    await expect(importBackup(new File(['not json'], 'x.json'))).rejects.toThrow(/backup/);
  });

  it('daily snapshot only once per ~day and keeps at most 14', async () => {
    await logOne();
    const before = (await listSnapshots()).length;
    await autoSnapshot();
    expect((await listSnapshots()).length).toBe(before); // recent one exists
    for (let i = 0; i < 20; i++) await takeSnapshot('test');
    expect((await listSnapshots()).length).toBe(14);
  });
});
