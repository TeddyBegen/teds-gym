import { useState } from 'react';
import type { Data } from '../lib/analytics';
import { workoutRecommendations } from '../lib/report';
import { upsertExercise } from '../lib/exercises';
import { addExerciseToWorkout } from '../lib/workout';
import { Icon } from './Icon';

/** "Recommended for this workout": last week's gaps that fit the session you're doing. */
export function WorkoutRecs({ data, workoutId }: { data: Data; workoutId: string }) {
  const [hidden, setHidden] = useState<string[]>([]);
  const recs = workoutRecommendations(data, workoutId).filter((r) => !hidden.includes(r.muscle));
  if (!recs.length) return null;
  return (
    <section className="card recs">
      <div className="eyebrow">Recommended for this workout</div>
      {recs.map((r) => (
        <div key={r.muscle} className="rec">
          <div className="rec-head">
            <strong>{r.muscle}</strong>
            <span className="muted small">{r.reason}</span>
            <button className="icon-btn rec-x" onClick={() => setHidden([...hidden, r.muscle])} aria-label="Dismiss">
              <Icon name="x" size={16} />
            </button>
          </div>
          {r.head && (
            <div className="small">
              Prioritise the <strong>{r.head.label.toLowerCase()}</strong>: <span className="muted">{r.head.tip}</span>
            </div>
          )}
          <div className="chips">
            {r.options.map((o) => (
              <button
                key={o.name}
                className="chip on"
                onClick={async () => {
                  const id = o.exerciseId ?? (await upsertExercise({ name: o.name, muscle: o.muscle, equipment: o.equipment }));
                  await addExerciseToWorkout(workoutId, id);
                }}
              >
                <Icon name="plus" size={14} /> {o.name}
                {o.head && <span className="chip-sub"> · {o.head.label.toLowerCase()}</span>}
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
