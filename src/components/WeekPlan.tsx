import { Link, useNavigate } from 'react-router-dom';
import type { Data } from '../lib/analytics';
import { planProgress, type PlanDay, type WeeklyReport } from '../lib/report';
import { startSuggestedWorkout } from '../lib/workout';
import { Icon } from './Icon';

export function planItems(data: Data, day: PlanDay) {
  const byId = new Map(data.exercises.map((e) => [e.id, e]));
  return [
    ...day.exerciseIds.flatMap((id) => {
      const e = byId.get(id);
      return e ? [{ name: e.name, muscle: e.muscle, equipment: e.equipment, exerciseId: e.id }] : [];
    }),
    ...day.additions.map((a) => ({ name: a.name, muscle: a.muscle, equipment: a.equipment, exerciseId: a.exerciseId })),
  ];
}

export function WeekPlanDays({ data, report, showDone = true }: { data: Data; report: WeeklyReport; showDone?: boolean }) {
  const navigate = useNavigate();
  const done = showDone ? planProgress(data, report) : report.plan.map(() => false);
  const byId = new Map(data.exercises.map((e) => [e.id, e]));
  const nextIdx = done.findIndex((d) => !d);
  const active = data.workouts.some((w) => w.endedAt == null);

  return (
    <ol className="plan-days">
      {report.plan.map((d, i) => (
        <li key={d.key} className={`plan-day ${done[i] ? 'done' : ''} ${i === nextIdx ? 'next' : ''}`}>
          <div className="plan-day-head">
            <span className="plan-day-title">
              {done[i] && <Icon name="check" size={16} />} {d.title}
              {d.extra && <span className="new-tag">extra</span>}
            </span>
            {!done[i] && (
              <button
                className={`chip ${i === nextIdx ? 'on' : ''}`}
                onClick={async () => {
                  await startSuggestedWorkout(planItems(data, d), active ? undefined : d.title);
                  navigate('/');
                }}
              >
                {active ? 'Add' : 'Start'}
              </button>
            )}
          </div>
          <div className="muted small">{d.exerciseIds.map((id) => byId.get(id)?.name).filter(Boolean).join(' · ')}</div>
          {d.additions.map((a) => (
            <div key={a.name} className="plan-add">
              <span className="plan-add-name">
                + {a.name} <span className="muted">· {a.sets} sets</span>
              </span>
              <span className="muted small">{a.why}</span>
            </div>
          ))}
        </li>
      ))}
    </ol>
  );
}

/** Compact "this week's plan" card for the Workout and Stats screens. */
export function WeekPlanCard({ data, report }: { data: Data; report: WeeklyReport }) {
  const lack = report.lacking.map((m) => m.muscle);
  return (
    <section className="card next-card">
      <div className="card-head">
        <div className="eyebrow">This week's plan</div>
        <Link className="link-btn small" to={`/report?w=${report.weekStart}`}>
          Weekly report
        </Link>
      </div>
      <p className="muted small next-reason">
        {report.allGood
          ? 'Last week you hit every muscle group as usual. Keep the same routine.'
          : `Last week ${lack.join(', ')} fell short, so the plan adds work for ${lack.length > 1 ? 'them' : 'it'}.`}
      </p>
      <WeekPlanDays data={data} report={report} />
    </section>
  );
}
