import { describe, expect, it } from 'vitest';
import type { Exercise, Workout, WorkoutSet } from '../db';
import { startOfWeek, type Data } from '../analytics';
import { classifySession, latestReport, planProgress, weeklyReport, workoutRecommendations } from '../report';

const DAY = 86400000;
// "Now" is a Wednesday; last week = the Mon–Sun before it.
const NOW = new Date('2026-12-09T18:00:00').getTime();
const THIS_WEEK = startOfWeek(NOW);
const LAST_WEEK = startOfWeek(THIS_WEEK - 3 * DAY);

const EX: Exercise[] = [
  ['Barbell Curl', 'Biceps', 'Barbell'],
  ['Hammer Curl', 'Biceps', 'Dumbbell'],
  ['Tricep Pushdown', 'Triceps', 'Cable'],
  ['Back Squat', 'Legs', 'Barbell'],
  ['Romanian Deadlift', 'Legs', 'Barbell'],
  ['Bench Press', 'Chest', 'Barbell'],
  ['Barbell Row', 'Back', 'Barbell'],
  ['Overhead Press', 'Shoulders', 'Barbell'],
  ['Hip Thrust', 'Glutes', 'Barbell'],
  ['Plank', 'Core', 'Bodyweight'],
].map(([name, muscle, equipment]) => ({ id: name, name, muscle, equipment, videos: [], createdAt: 0 }));

let n = 0;
function add(data: Data, start: number, name: string, items: [string, number][], open = false) {
  const id = `w${++n}`;
  data.workouts.push({ id, name, startedAt: start, endedAt: open ? undefined : start + 3600000, exerciseIds: items.map((i) => i[0]) } as Workout);
  for (const [ex, count] of items)
    for (let i = 0; i < count; i++)
      data.sets.push({ id: `s${++n}`, workoutId: id, exerciseId: ex, order: i, weight: 50, reps: 10, done: !open, performedAt: start } as WorkoutSet);
  return id;
}

/** A normal week: arms twice (curls + pushdowns), legs, push, pull. */
function normalWeek(data: Data, ws: number, skipTricepsOnThursday = false) {
  add(data, ws + 9 * 3600000, 'Arms', [['Barbell Curl', 3], ['Tricep Pushdown', 3]]);
  add(data, ws + 1 * DAY + 9 * 3600000, 'Legs', [['Back Squat', 3], ['Romanian Deadlift', 3], ['Hip Thrust', 3], ['Plank', 3]]);
  add(data, ws + 2 * DAY + 9 * 3600000, 'Upper', [['Bench Press', 3], ['Barbell Row', 3], ['Overhead Press', 3]]);
  add(data, ws + 3 * DAY + 9 * 3600000, 'Arms', skipTricepsOnThursday ? [['Barbell Curl', 3], ['Hammer Curl', 3]] : [['Hammer Curl', 3], ['Tricep Pushdown', 3]]);
}

function build(lastWeekSkips: boolean): Data {
  const data: Data = { workouts: [], sets: [], exercises: EX };
  for (let w = 5; w >= 2; w--) normalWeek(data, startOfWeek(LAST_WEEK - (w - 1) * 7 * DAY + DAY));
  normalWeek(data, LAST_WEEK, lastWeekSkips);
  return data;
}

describe('classifySession', () => {
  it('recognises common splits', () => {
    expect(classifySession({ Biceps: 6, Triceps: 3 })).toBe('Arms');
    expect(classifySession({ Legs: 9, Glutes: 3, Core: 3 })).toBe('Legs');
    expect(classifySession({ Chest: 6, Shoulders: 3, Triceps: 3 })).toBe('Push');
    expect(classifySession({ Chest: 3, Back: 3, Shoulders: 3 })).toBe('Upper');
  });
});

describe('weekly report', () => {
  it('flags triceps hit once instead of the usual twice, prioritising the long head', () => {
    const data = build(true);
    const r = weeklyReport(data, LAST_WEEK)!;
    expect(r.workouts).toBe(4);
    expect(r.usual?.muscleFreq.Triceps).toBe(2);
    const tri = r.lacking.find((m) => m.muscle === 'Triceps')!;
    expect(tri.status).toBe('low');
    expect(tri.reason).toBe('Hit 1× (usually 2×)');
    expect(tri.priority[0].key).toBe('triceps.long'); // pushdowns only ever hit lateral/medial
    expect(r.lacking.map((m) => m.muscle)).toEqual(['Triceps']);
    expect(r.allGood).toBe(false);

    // The plan adds long-head triceps work to the arm day that skipped them.
    const thursday = r.plan[3];
    expect(thursday.type).toBe('Arms');
    expect(thursday.additions).toHaveLength(1);
    expect(thursday.additions[0].head?.key).toBe('triceps.long');
    expect(thursday.additions[0].name).toMatch(/Overhead Tricep Extension/);
    expect(r.plan.slice(0, 3).every((d) => d.additions.length === 0)).toBe(true);
  });

  it('suggests nothing new when every muscle was hit as usual', () => {
    const r = weeklyReport(build(false), LAST_WEEK)!;
    expect(r.allGood).toBe(true);
    expect(r.plan.every((d) => d.additions.length === 0)).toBe(true);
  });

  it('first week: only flags muscles that were not hit at all', () => {
    const data: Data = { workouts: [], sets: [], exercises: EX };
    add(data, LAST_WEEK + 9 * 3600000, 'Arms', [['Barbell Curl', 3], ['Tricep Pushdown', 3]]);
    const r = weeklyReport(data, LAST_WEEK)!;
    expect(r.usual).toBeNull();
    expect(r.lacking.map((m) => m.muscle)).not.toContain('Biceps');
    expect(r.lacking.map((m) => m.muscle)).toContain('Legs');
    expect(r.lacking.every((m) => m.status === 'missed')).toBe(true);
  });
});

describe('carry-over into the next workout', () => {
  it('recommends long-head triceps when starting an arm workout this week', () => {
    const data = build(true);
    const wid = add(data, NOW - 600000, 'Arms', [['Barbell Curl', 3]], true);
    const recs = workoutRecommendations(data, wid, NOW);
    expect(recs).toHaveLength(1);
    expect(recs[0].muscle).toBe('Triceps');
    expect(recs[0].reason).toBe('Last week: hit 1× (usually 2×)');
    expect(recs[0].options[0].name).toMatch(/Overhead Tricep Extension/);
  });

  it('does not push triceps into a leg day, and stops once triceps are covered', () => {
    const data = build(true);
    const legs = add(data, NOW - 600000, 'Legs', [['Back Squat', 3]], true);
    expect(workoutRecommendations(data, legs, NOW)).toHaveLength(0);

    const data2 = build(true);
    const arms = add(data2, NOW - 600000, 'Arms', [['Barbell Curl', 3], ['Tricep Pushdown', 3]], true);
    expect(workoutRecommendations(data2, arms, NOW)).toHaveLength(0);
  });

  it('tracks plan progress this week by session type', () => {
    const data = build(true);
    add(data, THIS_WEEK + 9 * 3600000, 'Arms', [['Barbell Curl', 3], ['Tricep Pushdown', 3]]);
    const r = latestReport(data, NOW)!;
    expect(r.weekStart).toBe(LAST_WEEK);
    expect(planProgress(data, r, NOW)).toEqual([true, false, false, false]);
  });
});
