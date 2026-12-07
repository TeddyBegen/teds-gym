import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { MUSCLE_GROUPS } from '../lib/seed';
import { latestTopSets } from '../lib/stats';
import { fmtNum, relativeDays } from '../lib/format';
import { useSettings } from '../lib/settings';
import { Icon } from '../components/Icon';
import { ExerciseForm } from '../components/ExerciseForm';

export default function ExercisesPage() {
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const { unit } = useSettings();
  const exercises = useLiveQuery(() => db.exercises.orderBy('name').toArray(), []);
  const latest = useLiveQuery(() => latestTopSets(), []);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (exercises ?? [])
      .filter((e) => !muscle || e.muscle === muscle)
      .filter((e) => !needle || e.name.toLowerCase().includes(needle));
  }, [exercises, q, muscle]);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Exercises</h1>
        <button className="btn btn-accent btn-small" onClick={() => setCreating(true)}>
          <Icon name="plus" size={16} /> New
        </button>
      </div>
      <div className="search">
        <Icon name="search" size={18} />
        <input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="chips scroll-x">
        {MUSCLE_GROUPS.map((m) => (
          <button key={m} className={`chip ${muscle === m ? 'on' : ''}`} onClick={() => setMuscle(muscle === m ? null : m)}>
            {m}
          </button>
        ))}
      </div>
      <ul className="list">
        {list.map((e) => {
          const l = latest?.get(e.id);
          return (
            <li key={e.id}>
              <Link to={`/exercises/${e.id}`} className="row">
                <div className="row-main">
                  <div className="row-title">
                    {e.name} {e.videos.length > 0 && <span className="badge"><Icon name="play" size={10} /></span>}
                  </div>
                  <div className="row-sub">
                    {e.muscle}
                    {e.equipment ? ` · ${e.equipment}` : ''}
                  </div>
                </div>
                {l ? (
                  <div className="row-meta">
                    <div>
                      <strong>{fmtNum(l.set.weight)}</strong> {unit} × {fmtNum(l.set.reps)}
                    </div>
                    <div className="muted small">{relativeDays(l.date)}</div>
                  </div>
                ) : (
                  <Icon name="chevronRight" />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      <ExerciseForm open={creating} onClose={() => setCreating(false)} onSaved={(id) => navigate(`/exercises/${id}`)} />
    </div>
  );
}
