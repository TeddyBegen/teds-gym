import { describe, expect, it } from 'vitest';
import type { Exercise, Workout, WorkoutSet } from '../db';
import {
  exerciseTrends,
  insights,
  muscleSets,
  prTimeline,
  suggestNextWorkout,
  weekStreak,
  weeklyStats,
  type Data,
} from '../analytics';

const DAY = 86400000;
const NOW = new Date('2026-12-07T12:00:00').getTime();
let n = 0;
const ex = (name: string, muscle: string, equipment = 'Barbell', extra: Partial<Exercise> = {}): Exercise => ({
  id: name, name, muscle, equipment, videos: [], createdAt: 0, ...extra,
});

function build(sessions: { daysAgo: number; items: [string, number, number, number][] }[], exercises: Exercise[]): Data {
  const workouts: Workout[] = [];
  const sets: WorkoutSet[] = [];
  for (const s of sessions) {
    const id = `w${++n}`;
    const t = NOW - s.daysAgo * DAY;
    workouts.push({ id, startedAt: t, endedAt: t + 3600000, exerciseIds: [...new Set(s.items.map((i) => i[0]))] });
    for (const [exId, count, weight, reps] of s.items)
      for (let i = 0; i < count; i++)
        sets.push({ id: `s${++n}`, workoutId: id, exerciseId: exId, order: i, weight, reps, done: true, performedAt: t });
  }
  return { workouts, sets, exercises };
}

const EXS = [ex('Bench Press', 'Chest'), ex('Barbell Row', 'Back'), ex('Back Squat', 'Legs'), ex('Tricep Pushdown', 'Triceps', 'Cable')];

describe('analytics', () => {
  const data = build(
    [
      { daysAgo: 1, items: [['Bench Press', 3, 85, 8], ['Tricep Pushdown', 3, 30, 12]] },
      { daysAgo: 4, items: [['Bench Press', 3, 80, 10]] },
      { daysAgo: 8, items: [['Bench Press', 3, 80, 8]] },
      { daysAgo: 40, items: [['Bench Press', 3, 70, 8], ['Back Squat', 3, 100, 5]] },
    ],
    EXS,
  );

  it('counts working sets per muscle group in a window', () => {
    const wk = muscleSets(data, NOW - 7 * DAY);
    expect(wk.Chest).toBe(6);
    expect(wk.Triceps).toBe(3);
    expect(wk.Legs).toBe(0);
  });

  it('builds weekly stats and streaks', () => {
    const weeks = weeklyStats(data, 8, NOW);
    expect(weeks).toHaveLength(8);
    expect(weeks.reduce((a, w) => a + w.workouts, 0)).toBe(4);
    expect(weekStreak(data, NOW)).toBeGreaterThanOrEqual(2);
  });

  it('computes trends and PR timeline', () => {
    const t = exerciseTrends(data, NOW).find((x) => x.exercise.id === 'Bench Press')!;
    expect(t.status).toBe('progressing');
    expect(t.change30).toBeGreaterThan(0);
    const prs = prTimeline(data).filter((p) => p.exercise.id === 'Bench Press');
    expect(prs.length).toBeGreaterThanOrEqual(2);
    expect(prs[0].date).toBeGreaterThan(prs[prs.length - 1].date);
  });

  it('suggests the most neglected muscles with real exercises, avoiding recently trained ones', () => {
    const s = suggestNextWorkout(data, NOW);
    expect(s.muscles).not.toContain('Chest');
    expect(s.items.length).toBeGreaterThanOrEqual(3);
    for (const item of s.items) expect(s.muscles).toContain(item.muscle);
    // uses the user's own exercise when it fits
    if (s.muscles.includes('Legs')) expect(s.items.some((i) => i.exerciseId === 'Back Squat')).toBe(true);
  });

  it('produces balance insights', () => {
    const list = insights(data, NOW);
    expect(list.some((i) => i.muscle === 'Back' || i.muscle === 'Legs')).toBe(true);
    expect(insights({ workouts: [], sets: [], exercises: EXS }, NOW)[0].title).toMatch(/first workout/);
  });
});
