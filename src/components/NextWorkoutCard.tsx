import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { suggestNextWorkout } from '../lib/analytics';
import { startSuggestedWorkout } from '../lib/workout';
import { Icon } from './Icon';

/** "Do this next" card: the most neglected muscle groups and exercises to hit them. */
export function NextWorkoutCard({ compact }: { compact?: boolean }) {
  const navigate = useNavigate();
  const data = useLiveQuery(async () => {
    const [workouts, sets, exercises] = await Promise.all([db.workouts.toArray(), db.sets.toArray(), db.exercises.toArray()]);
    return { workouts, sets, exercises, active: workouts.some((w) => w.endedAt == null) };
  }, []);
  if (!data) return null;
  const s = suggestNextWorkout(data);
  if (!s.items.length) return null;

  return (
    <section className="card next-card">
      <div className="eyebrow">Suggested next workout</div>
      <h2 className="next-title">{s.title}</h2>
      <p className="muted small next-reason">{s.reason}</p>
      {!compact && (
        <ul className="next-list">
          {s.items.map((it) => (
            <li key={it.name}>
              <span>{it.name}</span>
              <span className="muted small">
                {it.muscle}
                {!it.exerciseId && <span className="new-tag">new</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {compact && <p className="small next-inline">{s.items.map((i) => i.name).join(' · ')}</p>}
      <button
        className="btn btn-accent btn-block"
        onClick={async () => {
          await startSuggestedWorkout(s.items, s.title);
          navigate('/');
        }}
      >
        <Icon name={data.active ? 'plus' : 'dumbbell'} /> {data.active ? 'Add to current workout' : 'Start this workout'}
      </button>
    </section>
  );
}
