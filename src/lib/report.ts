import type { Exercise, Workout, WorkoutSet } from './db';
import { MAJOR_MUSCLES, MUSCLE_TARGETS, muscleShare, prTimeline, startOfWeek, type Data, type PREvent } from './analytics';
import { exercisesForHead, headsForExercise, headsOfMuscle, HEAD_BY_KEY, type Head } from './anatomy';
import { CATALOG } from './catalog';
import { sessionBest } from './progression';

const DAY = 86400000;
const WEEK = 7 * DAY;
const BASELINE_WEEKS = 4;

export type SessionType = 'Arms' | 'Push' | 'Pull' | 'Legs' | 'Upper' | 'Full body';

/** Which muscle groups fit naturally into each kind of session. Core fits anywhere. */
export const TYPE_MUSCLES: Record<SessionType, string[]> = {
  Arms: ['Biceps', 'Triceps', 'Shoulders', 'Core'],
  Push: ['Chest', 'Shoulders', 'Triceps', 'Core'],
  Pull: ['Back', 'Biceps', 'Shoulders', 'Core'],
  Legs: ['Legs', 'Glutes', 'Core'],
  Upper: ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Core'],
  'Full body': MAJOR_MUSCLES,
};

const TYPE_FOR_MUSCLE: Record<string, SessionType> = {
  Biceps: 'Arms',
  Triceps: 'Arms',
  Chest: 'Push',
  Shoulders: 'Push',
  Back: 'Pull',
  Legs: 'Legs',
  Glutes: 'Legs',
  Core: 'Legs',
};

const working = (s: WorkoutSet) => s.done && !s.warmup;
const zero = () => Object.fromEntries(MAJOR_MUSCLES.map((m) => [m, 0])) as Record<string, number>;

/** Classify a session by where its sets went. */
export function classifySession(sets: Record<string, number>): SessionType {
  const v = (m: string) => sets[m] ?? 0;
  const total = MAJOR_MUSCLES.filter((m) => m !== 'Core').reduce((a, m) => a + v(m), 0);
  if (!total) return 'Full body';
  const arms = v('Biceps') + v('Triceps');
  const lower = v('Legs') + v('Glutes');
  const push = v('Chest') + v('Shoulders') + v('Triceps');
  const pull = v('Back') + v('Biceps');
  if (arms / total >= 0.6) return 'Arms';
  if (lower / total >= 0.6) return 'Legs';
  if (push / total >= 0.7) return 'Push';
  if (pull / total >= 0.7) return 'Pull';
  if ((push + pull) / total >= 0.75) return 'Upper';
  return 'Full body';
}

interface SessionInfo {
  workout: Workout;
  sets: Record<string, number>;
  type: SessionType;
  exerciseIds: string[];
}

function sessions(data: Data, from: number, to: number): SessionInfo[] {
  const byId = new Map(data.exercises.map((e) => [e.id, e]));
  return data.workouts
    .filter((w) => w.endedAt && w.startedAt >= from && w.startedAt < to)
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((w) => {
      const sets = zero();
      const used = new Set<string>();
      for (const s of data.sets) {
        if (s.workoutId !== w.id || !working(s)) continue;
        const ex = byId.get(s.exerciseId);
        if (!ex) continue;
        used.add(ex.id);
        for (const [m, f] of muscleShare(ex.muscle)) sets[m] += f;
      }
      return { workout: w, sets, type: classifySession(sets), exerciseIds: w.exerciseIds.filter((id) => used.has(id)) };
    })
    .filter((s) => s.exerciseIds.length);
}

function weekMuscles(ss: SessionInfo[]) {
  const sets = zero();
  const freq = zero();
  for (const s of ss)
    for (const m of MAJOR_MUSCLES) {
      sets[m] += s.sets[m];
      if (s.sets[m] > 0) freq[m]++;
    }
  return { sets, freq };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

export interface Usual {
  weeks: number;
  workouts: number;
  minutes: number;
  sets: number;
  muscleSets: Record<string, number>;
  muscleFreq: Record<string, number>;
}

/** Your usual week: averages over up to 4 previous weeks that had workouts. */
export function usualWeek(data: Data, weekStart: number): Usual | null {
  const weeks: SessionInfo[][] = [];
  for (let i = 1; i <= BASELINE_WEEKS; i++) {
    const ws = startOfWeek(weekStart - i * WEEK + DAY);
    const ss = sessions(data, ws, ws + WEEK);
    if (ss.length) weeks.push(ss);
  }
  if (!weeks.length) return null;
  const per = weeks.map(weekMuscles);
  const avg = (f: (i: number) => number) => weeks.reduce((a, _, i) => a + f(i), 0) / weeks.length;
  return {
    weeks: weeks.length,
    workouts: avg((i) => weeks[i].length),
    minutes: avg((i) => weeks[i].reduce((a, s) => a + (s.workout.endedAt! - s.workout.startedAt) / 60000, 0)),
    sets: avg((i) => MAJOR_MUSCLES.reduce((a, m) => a + per[i].sets[m], 0)),
    muscleSets: Object.fromEntries(MAJOR_MUSCLES.map((m) => [m, avg((i) => per[i].sets[m])])),
    muscleFreq: Object.fromEntries(MAJOR_MUSCLES.map((m) => [m, Math.round(median(per.map((p) => p.freq[m])))])),
  };
}

/** Sets per muscle head in a window (an exercise's first head gets a full set, secondary heads half). */
export function headSets(data: Data, from: number, to: number): Record<string, number> {
  const byId = new Map(data.exercises.map((e) => [e.id, e]));
  const out: Record<string, number> = {};
  for (const s of data.sets) {
    if (!working(s) || s.performedAt < from || s.performedAt >= to) continue;
    const ex = byId.get(s.exerciseId);
    if (!ex) continue;
    headsForExercise(ex.name).forEach((h, i) => (out[h] = (out[h] ?? 0) + (i === 0 ? 1 : 0.5)));
  }
  return out;
}

/** Heads of a muscle that got the least work recently (≤ half of the best-trained head). */
export function priorityHeads(muscle: string, hs: Record<string, number>): Head[] {
  const heads = headsOfMuscle(muscle);
  if (!heads.length) return [];
  const max = Math.max(...heads.map((h) => hs[h.key] ?? 0));
  return heads
    .filter((h) => (hs[h.key] ?? 0) <= max * 0.5)
    .sort((a, b) => (hs[a.key] ?? 0) - (hs[b.key] ?? 0))
    .slice(0, 2);
}

export interface MuscleReport {
  muscle: string;
  sets: number;
  freq: number;
  usualSets: number | null;
  usualFreq: number | null;
  status: 'ok' | 'low' | 'missed';
  reason: string;
  heads: { head: Head; sets: number }[];
  priority: Head[];
}

export interface ExerciseOption {
  name: string;
  muscle: string;
  equipment?: string;
  exerciseId?: string;
  head?: Head;
}

export interface PlanAddition extends ExerciseOption {
  sets: number;
  why: string;
}

export interface PlanDay {
  key: string;
  title: string;
  type: SessionType;
  exerciseIds: string[];
  additions: PlanAddition[];
  extra?: boolean;
}

export interface Gain {
  exercise: Exercise;
  before: number;
  after: number;
  pct: number;
}

export interface WeeklyReport {
  weekStart: number;
  weekEnd: number;
  workouts: number;
  minutes: number;
  sets: number;
  usual: Usual | null;
  prs: PREvent[];
  gains: Gain[];
  muscles: MuscleReport[];
  lacking: MuscleReport[];
  allGood: boolean;
  plan: PlanDay[];
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Pick an exercise for a muscle (and head): your favourites / most-used first, then the catalog. */
export function pickExercise(data: Data, muscle: string, head: Head | undefined, exclude: Set<string>): ExerciseOption | null {
  const names = head ? exercisesForHead(head.key) : CATALOG.filter((c) => c.muscle === muscle).map((c) => c.name.toLowerCase());
  const used = new Map<string, number>();
  for (const s of data.sets) if (working(s)) used.set(s.exerciseId, (used.get(s.exerciseId) ?? 0) + 1);
  const mine = data.exercises
    .filter((e) => names.includes(e.name.toLowerCase()) && !exclude.has(e.name.toLowerCase()))
    .sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0));
  if (mine[0] && (mine[0].favorite || used.get(mine[0].id))) {
    const e = mine[0];
    return { name: e.name, muscle: e.muscle, equipment: e.equipment, exerciseId: e.id, head };
  }
  for (const n of names) {
    if (exclude.has(n)) continue;
    const c = CATALOG.find((x) => x.name.toLowerCase() === n);
    if (!c || (c.muscle !== muscle && !head)) continue;
    const own = data.exercises.find((e) => e.name.toLowerCase() === n);
    return { name: c.name, muscle: c.muscle, equipment: c.equipment, exerciseId: own?.id, head };
  }
  return null;
}

export function weeklyReport(data: Data, weekStartTs: number): WeeklyReport | null {
  const weekStart = startOfWeek(weekStartTs);
  const weekEnd = startOfWeek(weekStart + WEEK + DAY);
  const ss = sessions(data, weekStart, weekEnd);
  if (!ss.length) return null;
  const usual = usualWeek(data, weekStart);
  const { sets, freq } = weekMuscles(ss);
  const hs = headSets(data, weekEnd - 4 * WEEK, weekEnd);
  const hsWeek = headSets(data, weekStart, weekEnd);

  const muscles: MuscleReport[] = MAJOR_MUSCLES.map((m) => {
    const usualSets = usual ? usual.muscleSets[m] : null;
    const usualFreq = usual ? usual.muscleFreq[m] : null;
    let status: MuscleReport['status'] = 'ok';
    let reason = `${r1(sets[m])} sets, ${freq[m]}×`;
    if (sets[m] === 0) {
      status = 'missed';
      reason = usualSets ? `Not trained (usually ${usualFreq}× / ~${Math.round(usualSets)} sets)` : 'Not trained this week';
    } else if (usualFreq != null && usualFreq > freq[m]) {
      status = 'low';
      reason = `Hit ${freq[m]}× (usually ${usualFreq}×)`;
    } else if (usualSets != null && usualSets >= 3 && sets[m] < usualSets * 0.7) {
      status = 'low';
      reason = `${r1(sets[m])} sets (usually ~${Math.round(usualSets)})`;
    }
    return {
      muscle: m,
      sets: sets[m],
      freq: freq[m],
      usualSets,
      usualFreq,
      status,
      reason,
      heads: headsOfMuscle(m).map((head) => ({ head, sets: hsWeek[head.key] ?? 0 })),
      priority: priorityHeads(m, hs),
    };
  });
  const lacking = muscles.filter((m) => m.status !== 'ok');

  // Improvements
  const prs = prTimeline(data).filter((p) => p.date >= weekStart && p.date < weekEnd);
  const gains: Gain[] = [];
  for (const ex of data.exercises) {
    const before = data.sets.filter((s) => s.exerciseId === ex.id && s.performedAt < weekStart);
    const during = data.sets.filter((s) => s.exerciseId === ex.id && s.performedAt >= weekStart && s.performedAt < weekEnd);
    const b = sessionBest(before)?.e1rm;
    const a = sessionBest(during)?.e1rm;
    if (a && b && a > b * 1.005) gains.push({ exercise: ex, before: b, after: a, pct: (a / b - 1) * 100 });
  }
  gains.sort((x, y) => y.pct - x.pct);

  // Plan for next week: repeat this week's sessions, adding work where a muscle fell short.
  const plan: PlanDay[] = ss.map((s) => ({
    key: s.workout.id,
    title: s.workout.name || `${s.type} day`,
    type: s.type,
    exerciseIds: s.exerciseIds,
    additions: [],
  }));
  const daySets = new Map(ss.map((s) => [s.workout.id, s.sets]));
  const names = (d: PlanDay) =>
    new Set([
      ...d.exerciseIds.map((id) => data.exercises.find((e) => e.id === id)?.name.toLowerCase() ?? ''),
      ...d.additions.map((a) => a.name.toLowerCase()),
    ]);

  for (const m of lacking) {
    const target = m.usualFreq ?? 1;
    const needSessions = Math.max(1, target - m.freq);
    const typical = m.usualSets ?? MUSCLE_TARGETS[m.muscle] / 2;
    const needSets = Math.max(3, Math.round(typical - m.sets));
    const fits = plan
      .filter((d) => !d.extra && TYPE_MUSCLES[d.type].includes(m.muscle))
      // Prefer days that skipped this muscle, then days of its natural type (triceps → arm day).
      .sort(
        (a, b) =>
          Number((daySets.get(a.key)?.[m.muscle] ?? 0) > 0) - Number((daySets.get(b.key)?.[m.muscle] ?? 0) > 0) ||
          Number(a.type !== TYPE_FOR_MUSCLE[m.muscle]) - Number(b.type !== TYPE_FOR_MUSCLE[m.muscle]),
      );
    const chosen = fits.filter((d) => !(daySets.get(d.key)?.[m.muscle] ?? 0)).slice(0, needSessions);
    while (chosen.length < needSessions) {
      const type = TYPE_FOR_MUSCLE[m.muscle];
      let extra = plan.find((d) => d.extra && TYPE_MUSCLES[d.type].includes(m.muscle));
      if (!extra || chosen.includes(extra)) {
        extra = { key: `extra-${m.muscle}-${chosen.length}`, title: `Extra ${type.toLowerCase()} session`, type, exerciseIds: [], additions: [], extra: true };
        plan.push(extra);
      }
      chosen.push(extra);
    }
    const perDay = Math.min(4, Math.max(2, Math.ceil(needSets / chosen.length)));
    chosen.forEach((d, i) => {
      const head = m.priority.length ? m.priority[i % m.priority.length] : undefined;
      const pick = pickExercise(data, m.muscle, head, names(d)) ?? pickExercise(data, m.muscle, undefined, names(d));
      if (!pick) return;
      d.additions.push({
        ...pick,
        sets: perDay,
        why: `${m.muscle}: ${m.reason.charAt(0).toLowerCase()}${m.reason.slice(1)}${head ? `. Prioritise ${head.label.toLowerCase()}` : ''}`,
      });
    });
  }

  return {
    weekStart,
    weekEnd,
    workouts: ss.length,
    minutes: ss.reduce((a, s) => a + (s.workout.endedAt! - s.workout.startedAt) / 60000, 0),
    sets: MAJOR_MUSCLES.reduce((a, m) => a + sets[m], 0),
    usual,
    prs,
    gains: gains.slice(0, 6),
    muscles,
    lacking,
    allGood: lacking.length === 0,
    plan,
  };
}

/** Report for the most recent completed week that had workouts (looks back up to 8 weeks). */
export function latestReport(data: Data, now = Date.now()): WeeklyReport | null {
  for (let i = 1; i <= 8; i++) {
    const r = weeklyReport(data, startOfWeek(now) - i * WEEK + DAY);
    if (r) return r;
  }
  return null;
}

export interface WorkoutRec {
  muscle: string;
  reason: string;
  head?: Head;
  options: ExerciseOption[];
  sets: number;
}

/**
 * Carry last week's gaps into the workout you're doing now: a muscle that fell short
 * last week (and hasn't been made up yet this week) is recommended if it fits the
 * kind of session you're doing, with exercises for its least-trained heads.
 */
export function workoutRecommendations(data: Data, workoutId: string, now = Date.now()): WorkoutRec[] {
  const report = latestReport(data, now);
  if (!report || report.allGood || report.weekEnd < startOfWeek(now) - WEEK) return [];
  const byId = new Map(data.exercises.map((e) => [e.id, e]));
  const current = data.workouts.find((w) => w.id === workoutId);
  if (!current) return [];

  // What this session is about so far (by planned sets, done or not).
  const planned = zero();
  for (const s of data.sets) {
    if (s.workoutId !== workoutId || s.warmup) continue;
    const ex = byId.get(s.exerciseId);
    if (ex) for (const [m, f] of muscleShare(ex.muscle)) planned[m] += f;
  }
  const hasExercises = current.exerciseIds.length > 0;
  const type = classifySession(planned);

  // Sessions already done this week (other than this one).
  const thisWeek = sessions(data, startOfWeek(now), now + DAY).filter((s) => s.workout.id !== workoutId);
  const { freq } = weekMuscles(thisWeek);
  const inWorkout = new Set(current.exerciseIds.map((id) => byId.get(id)?.name.toLowerCase() ?? ''));

  const recs: WorkoutRec[] = [];
  for (const m of report.lacking) {
    if (planned[m.muscle] > 0) continue; // already covered in this workout
    if (freq[m.muscle] >= Math.max(1, m.usualFreq ?? 1)) continue; // made up for it already this week
    if (hasExercises && !TYPE_MUSCLES[type].includes(m.muscle)) continue; // doesn't fit this session
    const options: ExerciseOption[] = [];
    for (const head of m.priority.length ? m.priority : [undefined]) {
      const pick = pickExercise(data, m.muscle, head, new Set([...inWorkout, ...options.map((o) => o.name.toLowerCase())]));
      if (pick) options.push(pick);
    }
    if (!options.length) continue;
    recs.push({
      muscle: m.muscle,
      reason: `Last week: ${m.reason.charAt(0).toLowerCase()}${m.reason.slice(1)}`,
      head: m.priority[0],
      options,
      sets: Math.min(4, Math.max(3, Math.round((m.usualSets ?? 6) - m.sets))),
    });
  }
  return recs;
}

/** Which plan days are already done this week (matched by session type). */
export function planProgress(data: Data, report: WeeklyReport, now = Date.now()): boolean[] {
  const types = sessions(data, startOfWeek(now), now + DAY).map((s) => s.type);
  return report.plan.map((d) => {
    const i = types.indexOf(d.type);
    if (i < 0) return false;
    types.splice(i, 1);
    return true;
  });
}

export { HEAD_BY_KEY };
