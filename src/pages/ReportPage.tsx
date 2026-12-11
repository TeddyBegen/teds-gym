import { useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { startOfWeek } from '../lib/analytics';
import { latestReport, weeklyReport } from '../lib/report';
import { fmtNum } from '../lib/format';
import { PR_LABEL } from '../lib/progression';
import { setSetting, useSettings } from '../lib/settings';
import { useAllData } from '../lib/useData';
import { WeekPlanDays } from '../components/WeekPlan';
import { Icon } from '../components/Icon';
import { Help } from '../components/Help';

const DAY = 86400000;
const range = (ws: number, we: number) =>
  `${new Date(ws).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${new Date(we - DAY).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;

export default function ReportPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { unit, reportSeen } = useSettings();
  const data = useAllData();
  const w = params.get('w');
  const report = data ? (w ? weeklyReport(data, Number(w)) : latestReport(data)) : undefined;

  useEffect(() => {
    if (report && report.weekStart > (reportSeen ?? 0)) setSetting('reportSeen', report.weekStart);
  }, [report?.weekStart]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return null;
  const weekStart = report?.weekStart ?? (w ? Number(w) : startOfWeek(Date.now()) - 7 * DAY);
  const go = (delta: number) => setParams({ w: String(startOfWeek(weekStart + delta * 7 * DAY + DAY)) });
  const isLatest = weekStart >= startOfWeek(Date.now()) - 7 * DAY;
  const isCurrent = weekStart >= startOfWeek(Date.now());

  return (
    <div className="page">
      <button className="back" onClick={() => navigate(-1)}>
        <Icon name="chevronLeft" /> Back
      </button>
      <div className="week-nav">
        <button className="icon-btn" onClick={() => go(-1)} aria-label="Previous week">
          <Icon name="chevronLeft" />
        </button>
        <div className="center">
          <h1>Weekly report</h1>
          <div className="muted">
            {range(weekStart, startOfWeek(weekStart + 8 * DAY))}
            {isCurrent && ' · in progress'}
          </div>
        </div>
        <button className="icon-btn" onClick={() => go(1)} disabled={isCurrent} aria-label="Next week">
          <Icon name="chevronRight" />
        </button>
      </div>

      {!report ? (
        <p className="muted center">No workouts this week.</p>
      ) : (
        <>
          <div className="kpis three">
            <Kpi label="workouts" value={report.workouts} usual={report.usual?.workouts} />
            <Kpi label="sets" value={Math.round(report.sets)} usual={report.usual?.sets} />
            <Kpi label="time" value={compactTime(report.minutes)} usual={report.usual ? compactTime(report.usual.minutes) : undefined} raw />
          </div>

          <section className="card">
            <h2 className="section-title flush">📈 Improvements</h2>
            {report.prs.length === 0 && report.gains.length === 0 && <p className="muted small">No new records this week. Consistency still counts!</p>}
            {report.gains.length > 0 && (
              <ul className="list">
                {report.gains.map((g) => (
                  <li key={g.exercise.id} className="pr-row">
                    <div className="row-main">
                      <Link to={`/exercises/${g.exercise.id}`} className="row-title">
                        {g.exercise.name}
                      </Link>
                      <div className="row-sub">
                        Est. 1RM {Math.round(g.before)} → {Math.round(g.after)} {unit}
                      </div>
                    </div>
                    <strong className="pos">+{g.pct.toFixed(1)}%</strong>
                  </li>
                ))}
              </ul>
            )}
            {report.prs.length > 0 && (
              <p className="small">
                🏆 {report.prs.length} PR{report.prs.length > 1 ? 's' : ''}:{' '}
                {report.prs
                  .slice(0, 6)
                  .map((p) => `${p.label}${fmtNum(p.set.weight)}×${fmtNum(p.set.reps)} (${PR_LABEL[p.kinds[0]].toLowerCase()})`)
                  .join(', ')}
              </p>
            )}
          </section>

          <section className="card">
            <h2 className="section-title flush">
              💪 Muscle groups{' '}
              <Help>
                {report.usual
                  ? `Compared with your usual week (average of the ${report.usual.weeks} weeks before).`
                  : 'Sets and sessions this week. From next week, compared with your usual week.'}
              </Help>
            </h2>
            <ul className="muscle-report">
              {report.muscles.map((m) => (
                <li key={m.muscle} className={m.status}>
                  <div className="mr-head">
                    <span className="mr-icon">{m.status === 'ok' ? '✓' : m.status === 'low' ? '!' : '✕'}</span>
                    <strong>{m.muscle}</strong>
                    <span className="muted small mr-nums">
                      {fmtNum(Math.round(m.sets * 10) / 10)} sets · {m.freq}×
                      {m.usualSets != null && ` (usual ~${Math.round(m.usualSets)} · ${m.usualFreq}×)`}
                    </span>
                  </div>
                  {m.status !== 'ok' && <div className="small mr-reason">{m.reason}</div>}
                  {m.heads.length > 0 && m.sets > 0 && (
                    <div className="heads">
                      {m.heads.map((h) => (
                        <span key={h.head.key} className={`head ${h.sets === 0 ? 'zero' : ''} ${m.status !== 'ok' && m.priority.some((p) => p.key === h.head.key) ? 'prio' : ''}`}>
                          {h.head.label} {fmtNum(Math.round(h.sets * 10) / 10)}
                        </span>
                      ))}
                    </div>
                  )}
                  {m.status !== 'ok' && m.priority[0] && (
                    <div className="muted small">
                      Prioritise <strong>{m.priority.map((p) => p.label.toLowerCase()).join(' & ')}</strong>: {m.priority[0].tip}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="card">
            <h2 className="section-title flush">🗓 Plan for next week</h2>
            <p className="muted small">
              {report.allGood
                ? 'You hit every muscle group as usual. No changes needed. Repeat your routine:'
                : 'Your usual sessions, with extra work where you fell short:'}
            </p>
            <WeekPlanDays data={data} report={report} showDone={isLatest && !isCurrent} />
          </section>
        </>
      )}
    </div>
  );
}

function Kpi({ label, value, usual, raw }: { label: string; value: number | string; usual?: number | string; raw?: boolean }) {
  const diff = typeof value === 'number' && typeof usual === 'number' ? value - usual : null;
  return (
    <div className="kpi">
      <div className="kpi-val">{value}</div>
      <div className="kpi-label">
        {label}
        {usual != null && (
          <>
            {' · usual '}
            {raw || typeof usual !== 'number' ? usual : fmtNum(Math.round(usual * 10) / 10)}
            {diff != null && Math.abs(diff) >= 0.5 && <span className={diff > 0 ? 'pos' : 'neg'}> ({diff > 0 ? '+' : ''}{fmtNum(Math.round(diff))})</span>}
          </>
        )}
      </div>
    </div>
  );
}

function compactTime(minutes: number) {
  const m = Math.round(minutes);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}
