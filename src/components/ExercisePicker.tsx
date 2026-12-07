import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid } from '../lib/db';
import { MUSCLE_GROUPS } from '../lib/seed';
import { latestTopSets } from '../lib/stats';
import { fmtNum, relativeDays } from '../lib/format';
import { useSettings } from '../lib/settings';
import { Sheet } from './Sheet';
import { Icon } from './Icon';

export function ExercisePicker({
  open,
  onClose,
  onPick,
  exclude = [],
}: {
  open: boolean;
  onClose: () => void;
  onPick: (exerciseId: string) => void;
  exclude?: string[];
}) {
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState<string | null>(null);
  const exercises = useLiveQuery(() => db.exercises.orderBy('name').toArray(), []);
  const latest = useLiveQuery(() => latestTopSets(), []);
  const { unit } = useSettings();

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (exercises ?? [])
      .filter((e) => !exclude.includes(e.id))
      .filter((e) => !muscle || e.muscle === muscle)
      .filter((e) => !needle || e.name.toLowerCase().includes(needle))
      .sort((a, b) => (latest?.get(b.id)?.date ?? 0) - (latest?.get(a.id)?.date ?? 0) || a.name.localeCompare(b.name));
  }, [exercises, latest, q, muscle, exclude]);

  const exact = exercises?.some((e) => e.name.toLowerCase() === q.trim().toLowerCase());

  async function create() {
    const id = uid();
    await db.exercises.add({ id, name: q.trim(), muscle: muscle ?? 'Other', videos: [], createdAt: Date.now() });
    pick(id);
  }

  function pick(id: string) {
    onPick(id);
    setQ('');
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title="Add exercise" tall>
      <div className="search">
        <Icon name="search" size={18} />
        <input placeholder="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="chips scroll-x">
        {MUSCLE_GROUPS.map((m) => (
          <button key={m} className={`chip ${muscle === m ? 'on' : ''}`} onClick={() => setMuscle(muscle === m ? null : m)}>
            {m}
          </button>
        ))}
      </div>
      {q.trim() && !exact && (
        <button className="row create-row" onClick={create}>
          <Icon name="plus" />
          <span>
            Create “<strong>{q.trim()}</strong>”{muscle ? ` (${muscle})` : ''}
          </span>
        </button>
      )}
      <ul className="list">
        {list.map((e) => {
          const l = latest?.get(e.id);
          return (
            <li key={e.id}>
              <button className="row" onClick={() => pick(e.id)}>
                <div className="row-main">
                  <div className="row-title">{e.name}</div>
                  <div className="row-sub">
                    {e.muscle}
                    {e.equipment ? ` · ${e.equipment}` : ''}
                  </div>
                </div>
                {l && (
                  <div className="row-meta">
                    <div>
                      {fmtNum(l.set.weight)} {unit} × {fmtNum(l.set.reps)}
                    </div>
                    <div className="muted small">{relativeDays(l.date)}</div>
                  </div>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
