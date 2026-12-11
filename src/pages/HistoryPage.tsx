import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { defaultWorkoutName, formatDate, formatDurationShort } from '../lib/format';
import { volume } from '../lib/stats';
import { useSettings } from '../lib/settings';
import { variantLabel, variantOf } from '../lib/variations';

export default function HistoryPage() {
  const { unit } = useSettings();
  const data = useLiveQuery(async () => {
    const workouts = (await db.workouts.orderBy('startedAt').reverse().toArray()).filter((w) => w.endedAt);
    const sets = await db.sets.toArray();
    const exercises = await db.exercises.toArray();
    return { workouts, sets, names: new Map(exercises.map((e) => [e.id, e.name])) };
  }, []);
  if (!data) return null;

  const groups = new Map<string, typeof data.workouts>();
  for (const w of data.workouts) {
    const key = new Date(w.startedAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    groups.set(key, [...(groups.get(key) ?? []), w]);
  }

  return (
    <div className="page">
      <h1>History</h1>
      {data.workouts.length === 0 && <p className="muted">No finished workouts yet.</p>}
      {[...groups].map(([month, ws]) => (
        <section key={month}>
          <h2 className="section-title">
            {month} <span className="muted">· {ws.length} workouts · {formatDurationShort(ws.reduce((s, w) => s + w.endedAt! - w.startedAt, 0))}</span>
          </h2>
          <ul className="list cards">
            {ws.map((w) => {
              const sets = data.sets.filter((s) => s.workoutId === w.id && s.done);
              return (
                <li key={w.id}>
                  <Link to={`/history/${w.id}`} className="card history-card">
                    <div className="history-top">
                      <strong>{w.name || defaultWorkoutName(w.startedAt)}</strong>
                      <span className="muted small">{formatDate(w.startedAt, { withTime: true })}</span>
                    </div>
                    <div className="stats-line">
                      <span>{formatDurationShort(w.endedAt! - w.startedAt)}</span>
                      <span>{sets.length} sets</span>
                      <span>
                        {Math.round(volume(sets)).toLocaleString()} {unit}
                      </span>
                    </div>
                    <ul className="history-ex">
                      {w.exerciseIds.map((id) => {
                        const es = sets.filter((s) => s.exerciseId === id).sort((a, b) => a.order - b.order);
                        return (
                          <li key={id}>
                            <span>
                              {es.length} × {data.names.get(id) ?? 'Deleted exercise'}
                              {variantLabel(variantOf(w, id)) && <span className="var-tag inline">{variantLabel(variantOf(w, id))}</span>}
                            </span>
                            <span className="muted">
                              {es
                                .filter((s) => !s.warmup)
                                .map((s) => `${s.weight ?? 0}×${s.reps ?? 0}`)
                                .join(', ')}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
