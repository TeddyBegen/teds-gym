import type { BackupData } from './backup';
import { CATALOG } from './catalog';
import type { Exercise, Workout, WorkoutSet } from './db';
import { MUSCLE_GROUPS } from './seed';

export interface RepCountImport {
  data: BackupData;
  /** Rows left out because nothing was logged on them (planned sets). */
  skipped: number;
  /** Names of exercises that don't exist here yet. */
  added: string[];
}

function parseCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') field += text[++i];
      else quoted = false;
    } else if (c === '"' && !field) quoted = true;
    else if (c === delimiter || c === '\n') {
      row.push(field.trim());
      field = '';
      if (c === '\n') {
        rows.push(row);
        row = [];
      }
    } else field += c;
  }
  if (quoted) throw new Error('This RepCount file looks cut off. Export it again.');
  rows.push([...row, field.trim()]);
  return rows.filter((r) => r.some(Boolean));
}

/** The export has local wall-clock times: "2026-10-16 18:34". */
function parseTime(s: string): number {
  const t = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s) ? Date.parse(s.replace(' ', 'T')) : NaN;
  if (Number.isNaN(t)) throw new Error(`Couldn't read the date “${s}” in the RepCount file.`);
  return t;
}

function parseNumber(s: string): number | null {
  if (!s) return null;
  const n = Number(s.replace(',', '.'));
  if (!Number.isFinite(n)) throw new Error(`Couldn't read the number “${s}” in the RepCount file.`);
  return n;
}

/** "Pull Ups", "Pull-up" and "pullup" are the same exercise. */
export const nameKey = (name: string) =>
  name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .map((w) => w.replace(/s$/, ''))
    .join('') || name;

/**
 * Converts RepCount's "Export to Excel" file (a CSV with one row per set) to backup data, to be merged with
 * importBackup. Returns null if the text isn't a RepCount export. Ids are derived from the file, so importing
 * a newer export updates earlier imports instead of duplicating them.
 */
export function parseRepCount(text: string, local: Exercise[]): RepCountImport | null {
  if (text.startsWith('PK')) throw new Error('This is an .xlsx workbook. Pick the CSV file RepCount exported, or save the workbook as CSV.');
  const csv = text.replace(/^\uFEFF/, '').trimStart();
  const delimiter = /^"?Workout Start"?([,;\t])/i.exec(csv)?.[1];
  if (!delimiter) return null;
  const [head, ...rows] = parseCsv(csv, delimiter);
  const header = head.map((h) => h.toLowerCase());
  for (const c of ['workout end', 'exercise', 'weight', 'reps'])
    if (!header.includes(c)) throw new Error(`The RepCount file has no “${c}” column.`);
  // The set type column isn't in any export we've seen; matched loosely so warm-ups stay out of PRs if it's there.
  const typeColumn = header.find((h) => h.includes('type')) ?? '';

  const exercises = new Map<string, Exercise>();
  const added: string[] = [];
  function exerciseFor(name: string, category: string): Exercise {
    const seen = exercises.get(name);
    if (seen) return seen;
    const key = nameKey(name);
    const id = `repcount-${key}`;
    let ex =
      local.find((e) => e.name.trim().toLowerCase() === name.toLowerCase()) ??
      local.find((e) => e.id === id || nameKey(e.name) === key) ??
      [...exercises.values()].find((e) => e.id === id);
    if (!ex) {
      const known = CATALOG.find((c) => nameKey(c.name) === key);
      const muscle = /^abs$/i.test(category) ? 'Core' : MUSCLE_GROUPS.find((m) => m.toLowerCase() === category.toLowerCase());
      ex = {
        id,
        name: known?.name ?? name,
        muscle: known?.muscle ?? muscle ?? 'Other',
        equipment: known?.equipment,
        videos: [],
        createdAt: Date.now(),
      };
      added.push(ex.name);
    }
    exercises.set(name, ex);
    return ex;
  }

  const workouts = new Map<string, Workout>();
  const sets: WorkoutSet[] = [];
  const counts = new Map<string, number>();
  /** 0, 1, 2… per key */
  const next = (key: string) => {
    const n = counts.get(key) ?? 0;
    counts.set(key, n + 1);
    return n;
  };
  let skipped = 0;
  for (const cells of rows) {
    const r: Record<string, string> = Object.fromEntries(header.map((h, i) => [h, cells[i] ?? '']));
    const reps = parseNumber(r.reps);
    // There are no fields for these, so timed and cardio sets keep them in the set's note.
    const extras = ['Duration', 'Distance', 'Kcal'].filter((c) => /[1-9]/.test(r[c.toLowerCase()] ?? '')).map((c) => `${c} ${r[c.toLowerCase()]}`);
    if (!r.exercise || (!reps && !extras.length)) {
      skipped++;
      continue;
    }
    const startedAt = parseTime(r['workout start']);
    const id = `repcount-${r['workout start'].replace(/\D/g, '')}`;
    let w = workouts.get(id);
    if (!w) {
      const endedAt = r['workout end'] ? Math.max(startedAt, parseTime(r['workout end'])) : startedAt;
      w = { id, name: r.name || undefined, startedAt, endedAt, exerciseIds: [] };
      workouts.set(id, w);
    }
    const ex = exerciseFor(r.exercise, r.category ?? '');
    if (!w.exerciseIds.includes(ex.id)) w.exerciseIds.push(ex.id);
    const n = next(id);
    const order = next(`${id} ${ex.id}`);
    sets.push({
      id: `${id}-${n}`, // not the exercise id: that differs between phones
      workoutId: id,
      exerciseId: ex.id,
      order,
      weight: parseNumber(r.weight),
      reps,
      done: true,
      warmup: /warm/i.test(r[typeColumn] ?? '') || undefined,
      note: [r.notes, ...extras].filter(Boolean).join(' · ') || undefined,
      performedAt: startedAt,
    });
  }
  if (!sets.length) throw new Error('No logged sets found in this RepCount file.');

  return {
    data: {
      app: 'teds-gym',
      version: 1,
      exportedAt: '',
      exercises: [...new Set(exercises.values())],
      workouts: [...workouts.values()],
      sets,
      settings: [],
    },
    skipped,
    added,
  };
}
