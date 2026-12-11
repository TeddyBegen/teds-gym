import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Exercise, type Workout, type WorkoutSet } from '../lib/db';
import { exerciseHistory, type ExerciseSession } from '../lib/stats';
import { addExerciseToWorkout, addSet, addWarmupSet, moveExercise, removeExerciseFromWorkout, setExerciseVariant } from '../lib/workout';
import { defaultDims, pickHistory, variantKey, variantLabel, variantOf } from '../lib/variations';
import { VariantPicker, VariationToggles } from './VariantPicker';
import { fmtNum, relativeDays } from '../lib/format';
import { useSettings } from '../lib/settings';
import {
  applySuggestion,
  DEFAULT_BAR,
  findPRs,
  platesPerSide,
  PR_LABEL,
  suggestNext,
  type PRKind,
} from '../lib/progression';
import { ExercisePicker } from './ExercisePicker';
import { NumInput } from './NumInput';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { VideoPanel } from './VideoPanel';
import { RestTimer } from './RestTimer';
import { unlockAudio } from '../lib/device';
import { confettiFrom, haptic } from '../lib/fx';
import { WorkoutRecs } from './WorkoutRecs';
import { useAllData } from '../lib/useData';
import { Help } from './Help';
import { Collapse } from './Collapse';

type Unit = 'kg' | 'lb';

export function WorkoutEditor({ workout, active }: { workout: Workout; active: boolean }) {
  const [picking, setPicking] = useState(false);
  const [rest, setRest] = useState<{ id: number; endsAt: number; total: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const settings = useSettings();
  const exercises = useLiveQuery(() => db.exercises.bulkGet(workout.exerciseIds), [workout.exerciseIds.join()]);
  const sets = useLiveQuery(() => db.sets.where('workoutId').equals(workout.id).toArray(), [workout.id]);
  const all = useAllData();

  const onSetDone = useCallback(() => {
    if (!active || !settings.restSeconds) return;
    setRest({ id: Date.now(), endsAt: Date.now() + settings.restSeconds * 1000, total: settings.restSeconds });
  }, [active, settings.restSeconds]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const bar = settings.barWeight ?? DEFAULT_BAR[settings.unit];

  return (
    <>
      {workout.exerciseIds.map((id, i) => {
        const ex = exercises?.[i];
        if (!ex) return null;
        return (
          <ExerciseBlock
            key={id}
            workout={workout}
            exercise={ex}
            sets={(sets ?? []).filter((s) => s.exerciseId === id).sort((a, b) => a.order - b.order)}
            unit={settings.unit}
            bar={bar}
            onSetDone={onSetDone}
            onPR={active ? setToast : undefined}
            isFirst={i === 0}
            isLast={i === workout.exerciseIds.length - 1}
          />
        );
      })}

      {active && all && <WorkoutRecs data={all} workoutId={workout.id} />}

      <button className="btn btn-block btn-ghost add-ex" onClick={() => setPicking(true)}>
        <Icon name="plus" /> Add exercise
      </button>

      <ExercisePicker
        open={picking}
        onClose={() => setPicking(false)}
        exclude={workout.exerciseIds}
        onPick={(id) => addExerciseToWorkout(workout.id, id)}
      />

      {toast && (
        <div key={toast} className="toast pr" role="status" onClick={() => setToast(null)}>
          {toast}
        </div>
      )}

      {rest && (
        <RestTimer
          key={rest.id}
          endsAt={rest.endsAt}
          total={rest.total}
          onChange={(endsAt) => setRest({ ...rest, endsAt })}
          onDone={() => setRest(null)}
        />
      )}
    </>
  );
}

function ExerciseBlock({
  workout,
  exercise,
  sets,
  unit,
  bar,
  onSetDone,
  onPR,
  isFirst,
  isLast,
}: {
  workout: Workout;
  exercise: Exercise;
  sets: WorkoutSet[];
  unit: Unit;
  bar: number;
  onSetDone: () => void;
  onPR?: (msg: string) => void;
  isFirst: boolean;
  isLast: boolean;
}) {
  const [menu, setMenu] = useState(false);
  const [video, setVideo] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [varSettings, setVarSettings] = useState(false);
  const allHistory = useLiveQuery<ExerciseSession[]>(
    async () =>
      (await exerciseHistory(exercise.id, workout.id)).filter((h) => h.workout.startedAt < workout.startedAt),
    [exercise.id, workout.id, workout.startedAt],
  );
  // Compare against sessions done the same way (grip, attachment…) when there are any.
  const variant = variantOf(workout, exercise.id);
  const picked = allHistory ? pickHistory(allHistory, exercise.id, variant) : null;
  const history = picked?.sessions;
  const otherVariation = !!picked && !picked.exact && !!allHistory?.length;
  const prev = history?.[0] ?? null;
  const prevVariant = prev ? variantLabel(variantOf(prev.workout, exercise.id)) : '';
  const prevSets = prev?.sets ?? [];
  const prevNote = prev?.workout.exerciseNotes?.[exercise.id];
  const note = workout.exerciseNotes?.[exercise.id] ?? '';

  const suggestion = prev ? suggestNext(prevSets, exercise, unit, history?.map((h) => h.sets)) : null;
  const pending = suggestion ? applySuggestion(sets, suggestion) : [];
  const alreadyApplied = pending.every((p) => {
    const s = sets.find((x) => x.id === p.id)!;
    return s.weight === p.weight && s.reps === p.reps;
  });

  // Each variation keeps its own records: the first wide-grip session isn't a PR over close-grip ones.
  const prs = history && picked?.exact ? findPRs(history.flatMap((h) => h.sets), sets) : new Map<string, PRKind[]>();

  // Announce records as they happen (not the ones already there when the screen opened).
  // Switching variation changes what counts as a record, so re-baseline instead of celebrating.
  const announced = useRef<Set<string> | null>(null);
  const announcedFor = useRef('');
  const vKey = variantKey(variant);
  useEffect(() => {
    if (!history) return;
    if (announced.current == null || announcedFor.current !== vKey) {
      announced.current = new Set(prs.keys());
      announcedFor.current = vKey;
      return;
    }
    for (const [id, kinds] of prs) {
      if (announced.current.has(id)) continue;
      announced.current.add(id);
      const s = sets.find((x) => x.id === id);
      if (s && onPR) {
        haptic([30, 50, 30, 50, 60]);
        confettiFrom(document.querySelector(`[data-set="${id}"] .check`), 0.9);
        onPR(`🏆 New PR! ${exercise.name}: ${fmtNum(s.weight)} ${unit} × ${fmtNum(s.reps)} (${kinds.map((k, i) => (i ? PR_LABEL[k].charAt(0).toLowerCase() + PR_LABEL[k].slice(1) : PR_LABEL[k])).join(', ')})`);
      }
    }
  });

  function setNote(text: string) {
    db.workouts.update(workout.id, { exerciseNotes: { ...(workout.exerciseNotes ?? {}), [exercise.id]: text } });
  }

  const nextSet = sets.find((s) => !s.done && !s.warmup) ?? sets.find((s) => !s.done);
  const plates = exercise.equipment === 'Barbell' && nextSet?.weight ? platesPerSide(nextSet.weight, bar, unit) : null;

  // Celebrate the moment every set of this exercise gets ticked (not when opening an already-finished one).
  const complete = workout.endedAt == null && sets.length > 0 && sets.every((s) => s.done);
  const [justCompleted, setJustCompleted] = useState(false);
  const wasComplete = useRef(complete);
  useEffect(() => {
    const became = complete && !wasComplete.current;
    wasComplete.current = complete;
    if (!became) return;
    setJustCompleted(true);
    haptic([20, 40, 20]);
    const t = setTimeout(() => setJustCompleted(false), 1200);
    return () => clearTimeout(t);
  }, [complete]);

  return (
    <section className={`card ex-block ${complete ? 'complete' : ''} ${justCompleted ? 'just-completed' : ''}`}>
      <header className="ex-head">
        <div className="ex-title">
          <Link to={`/exercises/${exercise.id}${vKey ? `?v=${encodeURIComponent(vKey)}` : ''}`}>{exercise.name}</Link>
          {complete && (
            <span className="ex-done-badge" aria-label="All sets done">
              <Icon name="check" size={12} />
            </span>
          )}
          {prev ? (
            <div className="last-line">
              Last {relativeDays(prev.workout.startedAt)}
              {otherVariation && prevVariant ? ` (${prevVariant})` : ''}: <strong>{lastSummary(prev.sets, unit)}</strong>
              {otherVariation && <div className="muted small">First time with this variation — compared with your last session</div>}
            </div>
          ) : (
            <div className="last-line muted">First time — no history yet</div>
          )}
          {prevNote && <div className="last-note">📝 {prevNote}</div>}
        </div>
        <button
          className={`icon-btn ${exercise.videos.length ? 'accent' : ''}`}
          onClick={() => setVideo(true)}
          aria-label="Form video"
        >
          <Icon name="play" />
        </button>
        <button className="icon-btn" onClick={() => setMenu(!menu)} aria-label="Exercise options">
          <Icon name="more" />
        </button>
      </header>

      <VariantPicker
        exercise={exercise}
        variant={variant}
        onChange={(v) => setExerciseVariant(workout.id, exercise.id, v)}
      />

      <Collapse open={menu}>
        <div className="ex-menu">
          <button className="chip" onClick={() => { setNoteOpen(true); setMenu(false); }}>
            <Icon name="edit" size={16} /> Note
          </button>
          <button className="chip" onClick={() => { setVarSettings(!varSettings); setMenu(false); }}>
            <Icon name="settings" size={16} /> Variations
          </button>
          <button className="chip" disabled={isFirst} onClick={() => moveExercise(workout.id, exercise.id, -1)}>
            <Icon name="up" size={16} /> Move up
          </button>
          <button className="chip" disabled={isLast} onClick={() => moveExercise(workout.id, exercise.id, 1)}>
            <Icon name="down" size={16} /> Move down
          </button>
          <button
            className="chip danger"
            onClick={() => {
              if (confirm(`Remove ${exercise.name} from this workout?`)) removeExerciseFromWorkout(workout.id, exercise.id);
            }}
          >
            <Icon name="trash" size={16} /> Remove
          </button>
        </div>
      </Collapse>

      <Collapse open={varSettings}>
        <div className="var-settings">
          <div className="set-menu-row">
            <strong className="small">Variations for {exercise.name}</strong>
            <button className="chip" onClick={() => setVarSettings(false)}>
              Done
            </button>
          </div>
          <VariationToggles
            value={exercise.variationDims ?? null}
            suggested={defaultDims(exercise)}
            onChange={(dims) => db.exercises.update(exercise.id, { variationDims: dims ?? undefined })}
          />
        </div>
      </Collapse>

      {suggestion && pending.length > 0 && (
        <div className={`suggest ${alreadyApplied ? 'applied' : ''}`}>
          <div className="suggest-text">
            <span className="suggest-title">
              <span className="suggest-label">{suggestion.kind === 'increase' ? 'Go up ↑' : suggestion.kind === 'deload' ? 'Deload ↓' : 'Aim for'}</span>{' '}
              <strong>
                {suggestion.weight != null ? `${fmtNum(suggestion.weight)} ${unit} × ` : ''}
                {suggestion.reps}
                {suggestion.kind === 'reps' ? '+' : ''} reps
              </strong>
            </span>
            <span className="muted small">{suggestion.reason}</span>
          </div>
          {alreadyApplied ? (
            <span className="chip on">
              <Icon name="check" size={14} /> Set
            </span>
          ) : (
            <button
              className="chip"
              onClick={() =>
                db.transaction('rw', db.sets, () =>
                  Promise.all(pending.map((p) => db.sets.update(p.id, { weight: p.weight, reps: p.reps }))),
                )
              }
            >
              Use
            </button>
          )}
        </div>
      )}

      {(noteOpen || note) && (
        <textarea
          className="ex-note"
          placeholder="Note for this exercise today (seat height, grip, how it felt…)"
          value={note}
          autoFocus={noteOpen && !note}
          onChange={(e) => setNote(e.target.value)}
        />
      )}

      <div className="warmup-bar">
        <button className="chip" onClick={() => addWarmupSet(workout.id, exercise.id)}>
          <Icon name="plus" size={14} /> Warm-up set
        </button>
      </div>
      <div className="sets">
        <div className="set-row set-head">
          <span>Set</span>
          <span>Previous</span>
          <span>{unit}</span>
          <span>Reps</span>
          <span />
        </div>
        {sets.map((s, i) => (
          <SetRow
            key={s.id}
            set={s}
            label={s.warmup ? 'W' : String(sets.slice(0, i + 1).filter((x) => !x.warmup).length)}
            prev={prevSets.filter((x) => !!x.warmup === !!s.warmup)[sets.slice(0, i).filter((x) => !!x.warmup === !!s.warmup).length]}
            pr={prs.get(s.id)}
            unit={unit}
            bar={bar}
            onDone={onSetDone}
          />
        ))}
      </div>
      <div className="ex-foot">
        <button className="btn btn-ghost" onClick={() => addSet(workout.id, exercise.id)}>
          <Icon name="plus" size={16} /> Add set
        </button>
        {plates && (
          <span className="plates-line" title={`Bar ${bar} ${unit}`}>
            <PlateChips plates={plates.plates} /> <span className="muted">per side</span>
            {plates.leftover > 0 && <span className="muted"> (+{fmtNum(plates.leftover)} {unit} left)</span>}
          </span>
        )}
      </div>

      <Sheet open={video} onClose={() => setVideo(false)} title={exercise.name} tall>
        <VideoPanel exercise={exercise} />
      </Sheet>
    </section>
  );
}

export function PlateChips({ plates }: { plates: number[] }) {
  if (!plates.length) return <span className="muted">Empty bar</span>;
  const grouped: [number, number][] = [];
  for (const p of plates) {
    const last = grouped[grouped.length - 1];
    if (last && last[0] === p) last[1]++;
    else grouped.push([p, 1]);
  }
  return (
    <span className="plates">
      {grouped.map(([p, c]) => (
        <span key={p} className="plate">
          {c > 1 ? `${c}×` : ''}
          {fmtNum(p)}
        </span>
      ))}
    </span>
  );
}

const RPE_VALUES = [6, 7, 8, 9, 10];

function SetRow({
  set,
  label,
  prev,
  pr,
  unit,
  bar,
  onDone,
}: {
  set: WorkoutSet;
  label: string;
  prev?: WorkoutSet;
  pr?: PRKind[];
  unit: Unit;
  bar: number;
  onDone: () => void;
}) {
  const [menu, setMenu] = useState(false);
  // 'pr' when a tick turned out to be a record. Plain ticks don't animate: they happen dozens of times a
  // session, so they must feel instant. Cleared by timer so it also resets when animations are off.
  const [pop, setPop] = useState<'' | 'pr'>('');
  const hadPR = useRef(!!pr);
  useEffect(() => {
    if (pr && !hadPR.current) setPop('pr');
    hadPR.current = !!pr;
  }, [pr]);
  useEffect(() => {
    if (!pop) return;
    const t = setTimeout(() => setPop(''), 1500);
    return () => clearTimeout(t);
  }, [pop]);
  const update = (patch: Partial<WorkoutSet>) => db.sets.update(set.id, patch);
  const plates = menu && set.weight ? platesPerSide(set.weight, bar, unit) : null;

  return (
    <>
      <div data-set={set.id} className={`set-row ${set.done ? 'done' : ''} ${set.warmup ? 'warmup' : ''} ${pop}`}>
        <button className="set-num" onClick={() => setMenu(!menu)} aria-label="Set options: warm-up, effort, note, plates">
          {label}
          {pr && <span className="pr-badge" title={pr.map((k) => PR_LABEL[k]).join(', ')}>🏆</span>}
        </button>
        <button
          className="prev"
          disabled={!prev}
          onClick={() => prev && update({ weight: prev.weight, reps: prev.reps })}
          title="Use previous"
        >
          {prev ? `${fmtNum(prev.weight)} × ${fmtNum(prev.reps)}` : '—'}
        </button>
        <NumInput
          className="num"
          ariaLabel="Weight"
          value={set.weight}
          placeholder={prev ? fmtNum(prev.weight) : '0'}
          onCommit={(weight) => update({ weight })}
        />
        <NumInput
          className="num"
          ariaLabel="Reps"
          decimals={false}
          value={set.reps}
          placeholder={prev ? fmtNum(prev.reps) : '0'}
          onCommit={(reps) => update({ reps })}
        />
        <button
          className={`check ${set.done ? 'on' : ''}`}
          aria-label={set.done ? 'Mark not done' : 'Mark done'}
          onClick={() => {
            unlockAudio();
            const done = !set.done;
            const patch: Partial<WorkoutSet> = { done };
            // Fill blanks from placeholder (previous) when ticking off.
            if (done && set.weight == null && prev) patch.weight = prev.weight;
            if (done && set.reps == null && prev) patch.reps = prev.reps;
            update(patch);
            if (done) {
              haptic();
              onDone();
            }
          }}
        >
          <Icon name="check" size={18} />
        </button>
      </div>

      <Collapse open={!!(set.rpe || set.note || pr) && !menu}>
        <div className="set-meta" onClick={() => setMenu(true)}>
          {pr && <span className="pr-text">🏆 {pr.map((k) => PR_LABEL[k]).join(' · ')}</span>}
          {set.rpe && <span className="rpe">RPE {set.rpe}</span>}
          {set.note && <span className="muted">{set.note}</span>}
        </div>
      </Collapse>

      <Collapse open={menu}>
        <div className="set-menu">
          <div className="set-menu-row">
            <span className="muted small">
              Effort (RPE) <Help>Reps you had left: 10 = none · 9 = 1 · 8 = 2 · 7 = 3.</Help>
            </span>
            <div className="chips">
              {RPE_VALUES.map((v) => (
                <button key={v} className={`chip ${set.rpe === v ? 'on' : ''}`} onClick={() => update({ rpe: set.rpe === v ? undefined : v })}>
                  {v}
                </button>
              ))}
            </div>
          </div>
          <input
            className="set-note"
            placeholder="Set note (optional)"
            defaultValue={set.note ?? ''}
            onChange={(e) => update({ note: e.target.value || undefined })}
          />
          {plates && (
            <div className="plates-line">
              <PlateChips plates={plates.plates} /> <span className="muted">per side · {fmtNum(bar)} {unit} bar</span>
            </div>
          )}
          <div className="chips">
            <button className="chip" onClick={() => update({ warmup: !set.warmup })}>
              {set.warmup ? 'Mark as working set' : 'Mark as warm-up'}
            </button>
            <button className="chip danger" onClick={() => db.sets.delete(set.id)}>
              <Icon name="trash" size={16} /> Delete set
            </button>
            <button className="chip" onClick={() => setMenu(false)}>
              Done
            </button>
          </div>
        </div>
      </Collapse>
    </>
  );
}

/** "3 × 10 @ 34 kg" when every set matched, else "34×10, 32×8 kg" (unit kept on the same line). */
function lastSummary(sets: { weight: number | null; reps: number | null }[], unit: string) {
  if (sets.length > 1 && sets.every((s) => s.weight === sets[0].weight && s.reps === sets[0].reps))
    return `${sets.length} × ${fmtNum(sets[0].reps)} @ ${fmtNum(sets[0].weight)} ${unit}`;
  return sets.map((s) => `${fmtNum(s.weight)}×${fmtNum(s.reps)}`).join(', ') + ` ${unit}`;
}
