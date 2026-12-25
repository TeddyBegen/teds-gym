import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { backupData, importBackup } from '../backup';
import { CATALOG } from '../catalog';
import { db } from '../db';
import { nameKey, parseRepCount } from '../repcount';
import { startWorkout } from '../workout';

const HEADER = 'Workout Start,Workout End,Exercise,Weight,Reps,Notes,Kcal,Distance,Duration,Category,Name,Bodyweight';
const CSV = `${HEADER}
2026-10-16 18:01,2026-10-16 18:34,"Pull Up",0,9,"",,,,"Back","Pull",
2026-10-16 18:01,2026-10-16 18:34,"Upper Back Row",40.5,8,"Slow, then ""fast""
second line",,,,"Back","Pull",
2026-10-16 18:01,2026-10-16 18:34,"Pull Up",0,7,"",,,,"Back","Pull",
2026-10-16 18:01,2026-10-16 18:34,"Reverse curls",,,"",,,,"Biceps","Pull",
2026-10-14 18:35,2026-10-14 19:13,"Bench press",65,9,"",,,,"Chest","Push",82.4
2026-10-14 18:35,2026-10-14 19:13,"Plank",,,"",,,00:01:30,"Abs","Push",
2026-07-13 12:28,2026-07-13 13:10,"Crunches"
`;
const parse = async (csv: string) => parseRepCount(csv, await db.exercises.toArray())!;

describe('RepCount import', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('groups rows into finished workouts and matches exercises already here', async () => {
    const before = await db.exercises.count();
    const { data, skipped, added } = await parse(CSV);
    expect(skipped).toBe(2); // the planned curls and the truncated last row
    expect(added).toEqual(['Upper Back Row']);
    await importBackup(data, 'merge');

    expect(await db.exercises.count()).toBe(before + 1);
    const [push, pull] = await db.workouts.orderBy('startedAt').toArray();
    expect([push.name, pull.name]).toEqual(['Push', 'Pull']);
    expect(pull.startedAt).toBe(new Date(2026, 9, 16, 18, 1).getTime());
    expect(pull.endedAt! - pull.startedAt).toBe(33 * 60000);

    const pullUp = (await db.exercises.where('name').equals('Pull-up').first())!;
    const sets = await db.sets.where('[workoutId+exerciseId]').equals([pull.id, pullUp.id]).sortBy('order');
    expect(sets.map((s) => [s.order, s.weight, s.reps, s.done])).toEqual([[0, 0, 9, true], [1, 0, 7, true]]);
    expect(data.sets.find((s) => s.weight === 40.5)?.note).toBe('Slow, then "fast"\nsecond line');
    expect(data.sets.find((s) => s.reps == null)?.note).toBe('Duration 00:01:30');
  });

  it('importing again adds nothing, and existing and active workouts survive', async () => {
    const active = await startWorkout();
    await db.workouts.add({ id: 'old', startedAt: 1, endedAt: 2, exerciseIds: [] });
    await importBackup((await parse(CSV)).data, 'merge');
    const counts = () => Promise.all([db.exercises.count(), db.workouts.count(), db.sets.count()]);
    const first = await counts();
    const again = await parse(CSV);
    expect(again.added).toEqual([]);
    await importBackup(again.data, 'merge');
    expect(await counts()).toEqual(first);
    expect(first[1]).toBe(4);
    expect(await db.workouts.get('old')).toBeTruthy();
    expect((await db.workouts.get(active))?.endedAt).toBeUndefined();
  });

  it('importing again after moving to a new phone does not duplicate sets', async () => {
    await importBackup((await parse(CSV)).data, 'merge');
    const backup = await backupData();
    await db.delete();
    await db.open(); // built-in exercises get new ids
    await importBackup(backup, 'merge');
    await importBackup((await parse(CSV)).data, 'merge');
    expect(await db.sets.count()).toBe(backup.sets.length);
    expect(await db.exercises.count()).toBe(backup.exercises.length);
  });

  it('reads a file re-saved by Excel with semicolons and decimal commas', async () => {
    const { data } = await parse('\uFEFFWorkout Start;Workout End;Exercise;Weight;Reps\r\n2026-10-16 18:01;;Bänkpress;42,5;8\r\n');
    expect(data.sets[0]).toMatchObject({ weight: 42.5, reps: 8 });
    expect(data.exercises[0].name).toBe('Bänkpress');
    expect(data.workouts[0].endedAt).toBe(data.workouts[0].startedAt); // never left "in progress"
  });

  it('rejects what it cannot read instead of dropping history', () => {
    expect(parseRepCount('{"app":"teds-gym"}', [])).toBeNull();
    expect(() => parseRepCount('PK\u0003\u0004', [])).toThrow(/CSV/);
    expect(() => parseRepCount(`${HEADER}\n16/10/2026 18:01,,Squat,100,5`, [])).toThrow(/date/);
    expect(() => parseRepCount(`${HEADER}\n2026-10-16 18:01,,Squat,heavy,5`, [])).toThrow(/number/);
    expect(() => parseRepCount(`${HEADER}\n2026-10-16 18:01,,"Squat,100,5`, [])).toThrow(/cut off/);
  });

  it('loose name matching never confuses two built-in exercises', () => {
    expect(new Set(CATALOG.map((c) => nameKey(c.name))).size).toBe(CATALOG.length);
  });
});
