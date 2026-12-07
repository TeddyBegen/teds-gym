import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Exercise, type Workout, type WorkoutSet } from '../lib/db';
import { exerciseHistory, type ExerciseSession } from '../lib/stats';
import { addExerciseToWorkout, addSet, moveExercise, removeExerciseFromWorkout } from '../lib/workout';
import { fmtNum, relativeDays } from '../lib/format';
import { useSettings } from '../lib/settings';
import { ExercisePicker } from './ExercisePicker';
import { NumInput } from './NumInput';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { VideoPanel } from './VideoPanel';
import { RestTimer } from './RestTimer';
import { unlockAudio } from '../lib/device';

export function WorkoutEditor({ workout, active }: { workout: Workout; active: boolean }) {
  const [picking, setPicking] = useState(false);
  const [rest, setRest] = useState<{ endsAt: number; total: number } | null>(null);
  const settings = useSettings();
  const exercises = useLiveQuery(() => db.exercises.bulkGet(workout.exerciseIds), [workout.exerciseIds.join()]);
  const sets = useLiveQuery(() => db.sets.where('workoutId').equals(workout.id).toArray(), [workout.id]);

  const onSetDone = useCallback(() => {
    if (!active || !settings.restSeconds) return;
    setRest({ endsAt: Date.now() + settings.restSeconds * 1000, total: settings.restSeconds });
  }, [active, settings.restSeconds]);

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
            onSetDone={onSetDone}
            isFirst={i === 0}
            isLast={i === workout.exerciseIds.length - 1}
          />
        );
      })}

      <button className="btn btn-block btn-ghost add-ex" onClick={() => setPicking(true)}>
        <Icon name="plus" /> Add exercise
      </button>

      <ExercisePicker
        open={picking}
        onClose={() => setPicking(false)}
        exclude={workout.exerciseIds}
        onPick={(id) => addExerciseToWorkout(workout.id, id)}
      />

      {rest && (
        <RestTimer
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
  onSetDone,
  isFirst,
  isLast,
}: {
  workout: Workout;
  exercise: Exercise;
  sets: WorkoutSet[];
  unit: string;
  onSetDone: () => void;
  isFirst: boolean;
  isLast: boolean;
}) {
  const [menu, setMenu] = useState(false);
  const [video, setVideo] = useState(false);
  const prev = useLiveQuery<ExerciseSession | null>(
    async () =>
      (await exerciseHistory(exercise.id, workout.id)).find((h) => h.workout.startedAt < workout.startedAt) ?? null,
    [exercise.id, workout.id, workout.startedAt],
  );
  const prevWorking = prev?.sets ?? [];

  return (
    <section className="card ex-block">
      <header className="ex-head">
        <div className="ex-title">
          <Link to={`/exercises/${exercise.id}`}>{exercise.name}</Link>
          {prev ? (
            <div className="last-line">
              Last {relativeDays(prev.workout.startedAt)}:{' '}
              <strong>{prev.sets.map((s) => `${fmtNum(s.weight)}×${fmtNum(s.reps)}`).join(', ')}</strong>
              <span className="muted"> {unit}</span>
            </div>
          ) : (
            <div className="last-line muted">First time — no history yet</div>
          )}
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

      {menu && (
        <div className="ex-menu">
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
      )}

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
            prev={prevWorking[i]}
            onDone={onSetDone}
          />
        ))}
      </div>
      <button className="btn btn-small btn-ghost" onClick={() => addSet(workout.id, exercise.id)}>
        <Icon name="plus" size={16} /> Add set
      </button>

      <Sheet open={video} onClose={() => setVideo(false)} title={exercise.name} tall>
        <VideoPanel exercise={exercise} />
      </Sheet>
    </section>
  );
}

function SetRow({
  set,
  label,
  prev,
  onDone,
}: {
  set: WorkoutSet;
  label: string;
  prev?: WorkoutSet;
  onDone: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const update = (patch: Partial<WorkoutSet>) => db.sets.update(set.id, patch);

  return (
    <>
      <div className={`set-row ${set.done ? 'done' : ''} ${set.warmup ? 'warmup' : ''}`}>
        <button className="set-num" onClick={() => setMenu(!menu)} aria-label="Set options">
          {label}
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
            if (done) onDone();
          }}
        >
          <Icon name="check" size={18} />
        </button>
      </div>
      {menu && (
        <div className="set-menu">
          <button
            className="chip"
            onClick={() => {
              update({ warmup: !set.warmup });
              setMenu(false);
            }}
          >
            {set.warmup ? 'Mark as working set' : 'Mark as warm-up'}
          </button>
          <button className="chip danger" onClick={() => db.sets.delete(set.id)}>
            <Icon name="trash" size={16} /> Delete set
          </button>
        </div>
      )}
    </>
  );
}
