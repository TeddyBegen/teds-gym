import type { Exercise, Workout } from './db';

/**
 * Exercise variations: grip, cable attachment, width, bench angle, stance… picked per session.
 * The chosen variation is stored on the workout (like per-exercise notes), so one exercise keeps a
 * single history, while "last time", progression targets and PRs prefer sessions done the same way.
 */
export type Variant = Record<string, string>;

export interface VariationDim {
  key: string;
  label: string;
  options: string[];
}

export const DIMENSIONS: VariationDim[] = [
  {
    key: 'attachment',
    label: 'Attachment',
    options: ['Straight bar', 'Rope', 'V-handle', 'D-handle', 'Wide lat bar', 'EZ bar', 'MAG grip', 'Ankle strap'],
  },
  { key: 'grip', label: 'Grip', options: ['Overhand', 'Underhand', 'Neutral', 'Mixed', 'Hook'] },
  { key: 'width', label: 'Width', options: ['Close', 'Shoulder', 'Wide'] },
  { key: 'angle', label: 'Bench', options: ['Flat', 'Low incline', 'Incline', 'Decline'] },
  { key: 'height', label: 'Pulley', options: ['Low', 'Mid', 'High'] },
  { key: 'stance', label: 'Stance', options: ['Narrow', 'Hip-width', 'Wide', 'Sumo', 'Staggered'] },
  { key: 'position', label: 'Position', options: ['Standing', 'Seated', 'Kneeling', 'Lying', 'Half-kneeling'] },
  { key: 'side', label: 'Sides', options: ['Both', 'Single-arm', 'Single-leg', 'Alternating'] },
];

export const DIM_BY_KEY = new Map(DIMENSIONS.map((d) => [d.key, d]));

const has = (name: string, re: RegExp) => re.test(name.toLowerCase());

/** Which variation pickers an exercise shows when the user hasn't chosen: guessed from equipment and name. */
export function defaultDims(ex: Pick<Exercise, 'name' | 'equipment' | 'muscle'>): string[] {
  const n = ex.name;
  const legsLift = has(n, /squat|leg press|deadlift|rdl|good morning|hip thrust|glute bridge|calf/);
  const pull = has(n, /pull-?up|chin|pulldown|row|pullover/);
  const press = has(n, /bench|press|fly|crossover|push-?up|dip/);
  // Bench angle only for free-weight bench work whose name doesn't already fix the angle.
  const benchy = has(n, /bench press|fly|dumbbell press|skull|chest-supported/) && !has(n, /incline|decline|smith|close-grip/);
  const out = new Set<string>();

  switch (ex.equipment) {
    case 'Cable':
      out.add('attachment').add('grip');
      if (has(n, /fly|crossover|raise|kickback|woodchop|curl|extension|pallof|face pull/)) out.add('height');
      if (has(n, /row|raise|curl|kickback|extension|fly|crossover|pushdown|woodchop|pallof/)) out.add('side');
      break;
    case 'Barbell':
      if (has(n, /squat|lunge|hip thrust|glute bridge|calf|good morning/)) out.add('stance');
      else if (has(n, /deadlift|rdl|rack pull/)) out.add('stance').add('grip');
      else out.add('grip').add('width');
      break;
    case 'Dumbbell':
      if (legsLift || has(n, /lunge|step-up|split squat/)) out.add('stance');
      else out.add('grip');
      if (has(n, /row|curl|raise|press|extension|kickback|fly/) && !legsLift) out.add('side');
      break;
    case 'Machine':
      if (legsLift || has(n, /leg|hack|pendulum|belt|adduct|abduct/)) out.add('stance');
      else out.add('grip').add('width');
      if (has(n, /row|press|curl|extension|kickback|leg/)) out.add('side');
      break;
    case 'Bodyweight':
      if (pull) out.add('grip').add('width');
      else if (has(n, /push-?up/)) out.add('width');
      else if (has(n, /squat|lunge|nordic|calf|tibialis/)) out.add('stance');
      break;
    case 'Kettlebell':
    case 'Band':
      out.add('grip').add('side');
      break;
    default:
      if (pull || press) out.add('grip');
  }
  if (benchy && (ex.equipment === 'Barbell' || ex.equipment === 'Dumbbell')) out.add('angle');
  if (has(n, /curl|extension|raise|shoulder press|overhead press|arnold/) && ex.equipment !== 'Machine') out.add('position');
  return DIMENSIONS.map((d) => d.key).filter((k) => out.has(k));
}

export function dimsFor(ex: Exercise): string[] {
  return ex.variationDims ?? defaultDims(ex);
}

export function optionsFor(ex: Exercise, key: string): string[] {
  const base = DIM_BY_KEY.get(key)?.options ?? [];
  const custom = ex.customVariants?.[key] ?? [];
  return [...base, ...custom.filter((c) => !base.includes(c))];
}

/** Drops empty values so {} and {grip: ''} compare equal. */
export function cleanVariant(v: Variant | undefined): Variant {
  const out: Variant = {};
  for (const d of DIMENSIONS) if (v?.[d.key]) out[d.key] = v[d.key];
  for (const [k, val] of Object.entries(v ?? {})) if (val && !(k in out)) out[k] = val;
  return out;
}

export function variantKey(v: Variant | undefined): string {
  const c = cleanVariant(v);
  return Object.keys(c)
    .sort()
    .map((k) => `${k}=${c[k]}`)
    .join('|');
}

export function sameVariant(a: Variant | undefined, b: Variant | undefined) {
  return variantKey(a) === variantKey(b);
}

export function variantOf(workout: Pick<Workout, 'exerciseVariants'>, exerciseId: string): Variant {
  return cleanVariant(workout.exerciseVariants?.[exerciseId]);
}

/** "Rope · Neutral · Single-arm" in the canonical dimension order. Empty string when no variation. */
export function variantLabel(v: Variant | undefined): string {
  const c = cleanVariant(v);
  return Object.values(c).join(' · ');
}

/**
 * Sessions to compare against: the ones done with the same variation, or every session when this
 * variation has never been done before (so a new grip still gets a sensible starting point).
 */
export function pickHistory<T extends { workout: Pick<Workout, 'exerciseVariants'> }>(
  history: T[],
  exerciseId: string,
  variant: Variant | undefined,
): { sessions: T[]; exact: boolean } {
  const key = variantKey(variant);
  const same = history.filter((h) => variantKey(h.workout.exerciseVariants?.[exerciseId]) === key);
  return same.length ? { sessions: same, exact: true } : { sessions: history, exact: false };
}

/** Distinct variations used in a history, most used first. */
export function variantsUsed(history: { workout: Pick<Workout, 'exerciseVariants'> }[], exerciseId: string) {
  const counts = new Map<string, { variant: Variant; count: number }>();
  for (const h of history) {
    const v = variantOf(h.workout, exerciseId);
    const k = variantKey(v);
    const e = counts.get(k) ?? { variant: v, count: 0 };
    e.count++;
    counts.set(k, e);
  }
  return [...counts.entries()].map(([key, e]) => ({ key, ...e })).sort((a, b) => b.count - a.count);
}
