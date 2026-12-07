import { db, uid, type WorkoutSet } from './db';
import { lastSession } from './stats';

export async function getActiveWorkout() {
  const all = await db.workouts.orderBy('startedAt').reverse().limit(20).toArray();
  return all.find((w) => w.endedAt == null) ?? null;
}

export async function startWorkout(): Promise<string> {
  const existing = await getActiveWorkout();
  if (existing) return existing.id;
  const id = uid();
  await db.workouts.add({ id, startedAt: Date.now(), exerciseIds: [] });
  return id;
}

/** Adds an exercise to a workout, pre-filling sets from the last time it was performed. */
export async function addExerciseToWorkout(workoutId: string, exerciseId: string) {
  const workout = await db.workouts.get(workoutId);
  if (!workout || workout.exerciseIds.includes(exerciseId)) return;
  const prev = await lastSession(exerciseId, workoutId);
  const template: Pick<WorkoutSet, 'weight' | 'reps' | 'warmup'>[] = prev?.sets.length
    ? prev.sets.map((s) => ({ weight: s.weight, reps: s.reps, warmup: s.warmup }))
    : [{ weight: null, reps: null }];
  await db.transaction('rw', db.workouts, db.sets, async () => {
    await db.workouts.update(workoutId, { exerciseIds: [...workout.exerciseIds, exerciseId] });
    await db.sets.bulkAdd(
      template.map((t, i) => ({
        id: uid(),
        workoutId,
        exerciseId,
        order: i,
        weight: t.weight,
        reps: t.reps,
        warmup: t.warmup,
        done: false,
        performedAt: workout.startedAt,
      })),
    );
  });
}

export async function removeExerciseFromWorkout(workoutId: string, exerciseId: string) {
  await db.transaction('rw', db.workouts, db.sets, async () => {
    const w = await db.workouts.get(workoutId);
    if (!w) return;
    await db.workouts.update(workoutId, { exerciseIds: w.exerciseIds.filter((id) => id !== exerciseId) });
    await db.sets.where('[workoutId+exerciseId]').equals([workoutId, exerciseId]).delete();
  });
}

export async function moveExercise(workoutId: string, exerciseId: string, dir: -1 | 1) {
  const w = await db.workouts.get(workoutId);
  if (!w) return;
  const ids = [...w.exerciseIds];
  const i = ids.indexOf(exerciseId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await db.workouts.update(workoutId, { exerciseIds: ids });
}

export async function addSet(workoutId: string, exerciseId: string) {
  const w = await db.workouts.get(workoutId);
  if (!w) return;
  const sets = await db.sets.where('[workoutId+exerciseId]').equals([workoutId, exerciseId]).sortBy('order');
  const last = sets[sets.length - 1];
  await db.sets.add({
    id: uid(),
    workoutId,
    exerciseId,
    order: (last?.order ?? -1) + 1,
    weight: last?.weight ?? null,
    reps: last?.reps ?? null,
    done: false,
    performedAt: w.startedAt,
  });
}

export async function finishWorkout(workoutId: string) {
  await db.transaction('rw', db.workouts, db.sets, async () => {
    // Drop sets that were never completed so history stays clean.
    await db.sets.where('workoutId').equals(workoutId).filter((s) => !s.done).delete();
    const remaining = await db.sets.where('workoutId').equals(workoutId).toArray();
    const used = new Set(remaining.map((s) => s.exerciseId));
    const w = await db.workouts.get(workoutId);
    await db.workouts.update(workoutId, {
      endedAt: Date.now(),
      exerciseIds: (w?.exerciseIds ?? []).filter((id) => used.has(id)),
    });
  });
}

export async function deleteWorkout(workoutId: string) {
  await db.transaction('rw', db.workouts, db.sets, async () => {
    await db.sets.where('workoutId').equals(workoutId).delete();
    await db.workouts.delete(workoutId);
  });
}

/** Re-sync denormalised performedAt if a workout's start time is edited. */
export async function setWorkoutTimes(workoutId: string, startedAt: number, endedAt: number | undefined) {
  await db.transaction('rw', db.workouts, db.sets, async () => {
    await db.workouts.update(workoutId, { startedAt, endedAt });
    await db.sets.where('workoutId').equals(workoutId).modify({ performedAt: startedAt });
  });
}
