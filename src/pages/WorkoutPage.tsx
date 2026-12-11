import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Workout } from '../lib/db';
import { addExerciseToWorkout, bodyweightIds, deleteWorkout, finishWorkout, isLogged, startWorkout } from '../lib/workout';
import { defaultWorkoutName, formatDate, formatDuration, formatDurationShort } from '../lib/format';
import { WorkoutEditor } from '../components/WorkoutEditor';
import { NextWorkoutCard } from '../components/NextWorkoutCard';
import { ReportBanner } from '../components/ReportBanner';
import { BackupReminder, RestoreCard } from '../components/BackupCards';
import { Icon } from '../components/Icon';
import { volume } from '../lib/stats';
import { useSettings } from '../lib/settings';
import { wakeLockEffect } from '../lib/device';
import { confirmPause } from '../lib/fx';

export default function WorkoutPage() {
  const active = useLiveQuery(
    async () => (await db.workouts.filter((w) => w.endedAt == null).first()) ?? null,
    [],
  );
  if (active === undefined) return null;
  return active ? <ActiveWorkout workout={active} /> : <StartScreen />;
}

function useNow(interval = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(t);
  }, [interval]);
  return now;
}

function ActiveWorkout({ workout }: { workout: Workout }) {
  const now = useNow();
  useEffect(wakeLockEffect, []);
  const navigate = useNavigate();
  const { unit } = useSettings();
  const sets = useLiveQuery(() => db.sets.where('workoutId').equals(workout.id).toArray(), [workout.id]) ?? [];
  const done = sets.filter((s) => s.done);
  const allDone = sets.length > 0 && done.length === sets.length;
  const [finishing, setFinishing] = useState(false);

  async function finish() {
    if (finishing) return;
    const bw = await bodyweightIds(workout.exerciseIds);
    if (!sets.some((s) => isLogged(s, bw.has(s.exerciseId)))) {
      if (confirm('Nothing logged yet. Discard this workout?')) await deleteWorkout(workout.id);
      return;
    }
    // Pulse first, then save: once endedAt is set this screen is replaced by the start screen.
    setFinishing(true);
    await confirmPause();
    try {
      await finishWorkout(workout.id);
    } catch (e) {
      setFinishing(false);
      throw e;
    }
    navigate(`/history/${workout.id}?celebrate=1`);
  }

  return (
    <div className="page page-enter">
      <header className="workout-head">
        <div>
          <input
            className="title-input"
            value={workout.name ?? ''}
            placeholder={defaultWorkoutName(workout.startedAt)}
            onChange={(e) => db.workouts.update(workout.id, { name: e.target.value })}
          />
          <div className="stats-line">
            <span className="timer">
              <Icon name="clock" size={16} /> {formatDuration(now - workout.startedAt)}
            </span>
            <span key={`s${done.length}`} className="bump">
              {done.length} sets
            </span>
            <span key={`v${Math.round(volume(sets))}`} className="bump">
              {Math.round(volume(sets)).toLocaleString()} {unit}
            </span>
          </div>
        </div>
        <button className={`btn btn-accent ${finishing ? 'confirmed' : allDone ? 'finish-ready' : ''}`} onClick={finish}>
          {finishing ? <Icon name="check" size={20} /> : 'Finish'}
        </button>
      </header>

      <WorkoutEditor workout={workout} active />

      {/* The main action again, full width in thumb reach at the end of the list. */}
      <button className={`btn btn-accent btn-big btn-block ${finishing ? 'confirmed' : ''}`} onClick={finish}>
        {finishing ? <Icon name="check" size={24} /> : 'Finish workout'}
      </button>

      <button
        className="btn btn-block btn-text danger"
        onClick={() => confirm('Discard this workout? Nothing will be saved.') && deleteWorkout(workout.id)}
      >
        Discard workout
      </button>
    </div>
  );
}

function StartScreen() {
  const recent = useLiveQuery(() => db.workouts.orderBy('startedAt').reverse().limit(8).toArray(), []);
  const exercises = useLiveQuery(() => db.exercises.toArray(), []);
  const names = new Map(exercises?.map((e) => [e.id, e.name]));
  const weekAgo = Date.now() - 7 * 86400000;
  const thisWeek = (recent ?? []).filter((w) => w.startedAt > weekAgo && w.endedAt);

  async function repeat(w: Workout) {
    const id = await startWorkout();
    for (const exId of w.exerciseIds) await addExerciseToWorkout(id, exId);
    if (w.name) await db.workouts.update(id, { name: w.name });
  }

  return (
    <div className="page">
      <h1>Ted's Gym</h1>
      <button className="btn btn-accent btn-block btn-big start-btn" onClick={() => startWorkout()}>
        <Icon name="plus" /> Start empty workout
      </button>

      <RestoreCard />
      <BackupReminder />
      <ReportBanner />
      <NextWorkoutCard compact />

      {thisWeek.length > 0 && (
        <div className="kpis">
          <div className="kpi">
            <div className="kpi-val">{thisWeek.length}</div>
            <div className="kpi-label">workouts last 7 days</div>
          </div>
          <div className="kpi">
            <div className="kpi-val">
              {formatDurationShort(thisWeek.reduce((s, w) => s + (w.endedAt! - w.startedAt), 0))}
            </div>
            <div className="kpi-label">time trained</div>
          </div>
        </div>
      )}

      {!!recent?.length && (
        <>
          <h2 className="section-title">Repeat a recent workout</h2>
          <ul className="list cards">
            {recent
              .filter((w) => w.endedAt && w.exerciseIds.length)
              .map((w) => (
                <li key={w.id} className="card repeat-card">
                  <Link to={`/history/${w.id}`} className="row-main">
                    <div className="row-title">{w.name || defaultWorkoutName(w.startedAt)}</div>
                    <div className="row-sub">
                      {formatDate(w.startedAt)} · {formatDurationShort(w.endedAt! - w.startedAt)}
                    </div>
                    <div className="row-sub">{w.exerciseIds.map((id) => names.get(id) ?? '?').join(', ')}</div>
                  </Link>
                  <button className="btn btn-small" onClick={() => repeat(w)}>
                    <Icon name="repeat" size={16} /> Repeat
                  </button>
                </li>
              ))}
          </ul>
        </>
      )}

      {recent?.length === 0 && (
        <p className="muted center">
          Start a workout, add exercises and tick off each set. Next time you'll see exactly what you lifted last time.
        </p>
      )}
    </div>
  );
}
