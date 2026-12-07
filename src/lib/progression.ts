import type { Exercise, WorkoutSet } from './db';
import { e1rm } from './stats';

export const DEFAULT_REP_MIN = 8;
export const DEFAULT_REP_MAX = 12;

export function defaultIncrement(equipment: string | undefined, unit: 'kg' | 'lb'): number {
  if (unit === 'lb') return equipment === 'Machine' || equipment === 'Cable' ? 10 : 5;
  switch (equipment) {
    case 'Dumbbell':
      return 2;
    case 'Kettlebell':
      return 4;
    case 'Machine':
    case 'Cable':
      return 5;
    default:
      return 2.5;
  }
}

export interface Suggestion {
  kind: 'increase' | 'reps';
  weight: number | null;
  reps: number;
  reason: string;
}

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Double progression: work inside a rep range (default 8–12). When every set at your
 * top weight reaches the top of the range, add weight and drop back to the bottom;
 * otherwise keep the weight and add a rep.
 */
export function suggestNext(
  lastSets: WorkoutSet[],
  exercise: Pick<Exercise, 'equipment' | 'repMin' | 'repMax' | 'increment'>,
  unit: 'kg' | 'lb',
): Suggestion | null {
  const working = lastSets.filter((s) => !s.warmup && s.done && s.reps != null && s.reps > 0);
  if (!working.length) return null;
  const min = exercise.repMin ?? DEFAULT_REP_MIN;
  const max = Math.max(exercise.repMax ?? DEFAULT_REP_MAX, min);
  const inc = exercise.increment ?? defaultIncrement(exercise.equipment, unit);
  const topWeight = Math.max(...working.map((s) => s.weight ?? 0));
  const top = working.filter((s) => (s.weight ?? 0) === topWeight);
  const lowest = Math.min(...top.map((s) => s.reps!));

  if (topWeight <= 0) {
    return { kind: 'reps', weight: null, reps: lowest + 1, reason: `Beat ${lowest} reps on every set` };
  }
  if (lowest >= max) {
    return {
      kind: 'increase',
      weight: round(topWeight + inc),
      reps: min,
      reason: `You hit ${max}+ reps on ${top.length > 1 ? `all ${top.length} sets` : 'your top set'}`,
    };
  }
  return {
    kind: 'reps',
    weight: topWeight,
    reps: Math.min(lowest + 1, max),
    reason: `Add a rep. Reach ${max} on every set, then go up ${inc} ${unit}`,
  };
}

/** New values for the not-yet-done working sets when applying a suggestion. */
export function applySuggestion(sets: WorkoutSet[], s: Suggestion): { id: string; weight: number | null; reps: number }[] {
  return sets
    .filter((x) => !x.done && !x.warmup)
    .map((x) => ({
      id: x.id,
      weight: s.weight ?? x.weight,
      reps: s.kind === 'increase' ? s.reps : Math.max(x.reps ?? 0, s.reps),
    }));
}

// ---- Personal records ----

export type PRKind = 'weight' | 'e1rm' | 'reps';

export const PR_LABEL: Record<PRKind, string> = {
  weight: 'Heaviest weight',
  e1rm: 'Best est. 1RM',
  reps: 'Most reps at this weight',
};

const isWorking = (s: WorkoutSet) => s.done && !s.warmup && s.weight != null && s.reps != null && s.reps > 0;

/**
 * Which sets in `current` (in order) beat everything before them.
 * Nothing counts as a record the first time an exercise is logged.
 */
export function findPRs(prior: WorkoutSet[], current: WorkoutSet[]): Map<string, PRKind[]> {
  const out = new Map<string, PRKind[]>();
  const seen = prior.filter(isWorking);
  if (!seen.length) return out;
  let maxW = Math.max(...seen.map((s) => s.weight!));
  let maxE = Math.max(...seen.map((s) => e1rm(s.weight!, s.reps!)));
  const history = seen.map((s) => ({ w: s.weight!, r: s.reps! }));

  for (const s of current.filter(isWorking)) {
    const w = s.weight!;
    const r = s.reps!;
    const kinds: PRKind[] = [];
    if (w > maxW) kinds.push('weight');
    const est = e1rm(w, r);
    if (w > 0 && est > maxE + 0.01) kinds.push('e1rm');
    const atOrAbove = history.filter((h) => h.w >= w);
    if (!kinds.includes('weight') && atOrAbove.length && r > Math.max(...atOrAbove.map((h) => h.r))) kinds.push('reps');
    if (kinds.length) out.set(s.id, kinds);
    maxW = Math.max(maxW, w);
    maxE = Math.max(maxE, est);
    history.push({ w, r });
  }
  return out;
}

// ---- Plate calculator ----

export const PLATES = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lb: [45, 35, 25, 10, 5, 2.5] } as const;
export const DEFAULT_BAR = { kg: 20, lb: 45 } as const;

/** Greedy plate breakdown for one side of the bar. */
export function platesPerSide(total: number, bar: number, unit: 'kg' | 'lb'): { plates: number[]; leftover: number } | null {
  if (!(total > bar)) return null;
  let side = round((total - bar) / 2);
  const plates: number[] = [];
  for (const p of PLATES[unit]) {
    while (side + 1e-9 >= p) {
      plates.push(p);
      side = round(side - p);
    }
  }
  return { plates, leftover: round(side * 2) };
}
