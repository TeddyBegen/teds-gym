import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import {
  exerciseTrends,
  insights,
  lastTrained,
  MAJOR_MUSCLES,
  MUSCLE_TARGETS,
  muscleSets,
  prTimeline,
  weekStreak,
  weeklyStats,
  type Insight,
  type TrendStatus,
} from '../lib/analytics';
import { repMax, PR_LABEL } from '../lib/progression';
import { fmtNum, formatDate, formatDurationShort, relativeDays } from '../lib/format';
import { useSettings } from '../lib/settings';
import { NextWorkoutCard } from '../components/NextWorkoutCard';
import { Icon } from '../components/Icon';
import { latestReport, usualWeek } from '../lib/report';
import { startOfWeek as weekStartOf } from '../lib/analytics';
import { variantLabel } from '../lib/variations';
import { Seg } from '../components/Seg';
import { Help } from '../components/Help';

const DAY = 86400000;
const STATUS: Record<TrendStatus, { label: string; cls: string }> = {
  progressing: { label: '↑ Progressing', cls: 'good' },
  steady: { label: '→ Steady', cls: '' },
  stalled: { label: '⏸ Stalled', cls: 'warn' },
  declining: { label: '↓ Declining', cls: 'bad' },
  new: { label: 'New', cls: '' },
};

export default function StatsPage() {
  const { unit } = useSettings();
  const [metric, setMetric] = useState<'workouts' | 'sets' | 'volume'>('workouts');
  const [range, setRange] = useState<'week' | 28>('week');
  const data = useLiveQuery(async () => {
    const [workouts, sets, exercises] = await Promise.all([db.workouts.toArray(), db.sets.toArray(), db.exercises.toArray()]);
    return { workouts, sets, exercises };
  }, []);
  if (!data) return null;

  const now = Date.now();
  const finished = data.workouts.filter((w) => w.endedAt);
  const last7 = finished.filter((w) => w.startedAt >= now - 7 * DAY);
  const last30 = finished.filter((w) => w.startedAt >= now - 30 * DAY);
  const mins = (ws: typeof finished) => ws.reduce((a, w) => a + (w.endedAt! - w.startedAt), 0);
  const weeks = weeklyStats(data, 12, now);
  const thisWeek = weekStartOf(now);
  const ms = muscleSets(data, range === 'week' ? thisWeek : now - range * DAY);
  const lt = lastTrained(data);
  const trends = exerciseTrends(data, now);
  const prs = prTimeline(data).filter((p) => p.date >= now - 30 * DAY);
  const report = latestReport(data, now);
  const usual = usualWeek(data, thisWeek);
  const reportTips: Insight[] = (report?.lacking ?? []).map((m) => ({
    tone: 'warn',
    muscle: m.muscle,
    title: `${m.muscle} fell short last week`,
    detail: `${m.reason}.${m.priority[0] ? ` Prioritise ${m.priority.map((p) => p.label.toLowerCase()).join(' & ')}: ${m.priority[0].tip}` : ''}`,
  }));
  const tips = [...reportTips, ...insights(data, now, { skipNeglected: !!usual })];
  const factor = range === 'week' ? 1 : range / 7;

  return (
    <div className="page">
      <h1>Stats</h1>

      <div className="kpis">
        <div className="kpi">
          <div className="kpi-val">{last7.length}</div>
          <div className="kpi-label">workouts · 7 days ({formatDurationShort(mins(last7))})</div>
        </div>
        <div className="kpi">
          <div className="kpi-val">{weekStreak(data, now)}</div>
          <div className="kpi-label">week streak</div>
        </div>
        <div className="kpi">
          <div className="kpi-val">{last30.length}</div>
          <div className="kpi-label">workouts · 30 days</div>
        </div>
        <div className="kpi">
          <div className="kpi-val">{finished.length ? formatDurationShort(mins(finished) / finished.length) : '–'}</div>
          <div className="kpi-label">avg session · {finished.length} total</div>
        </div>
      </div>

      {report && (
        <Link to={`/report?w=${report.weekStart}`} className="card report-banner">
          <span className="report-icon">
            <Icon name="chart" size={22} />
          </span>
          <span>
            <strong>Weekly report</strong>
            <span className="muted small">
              {' '}
              {new Date(report.weekStart).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} week ·{' '}
              {report.allGood ? 'every muscle hit' : `${report.lacking.map((m) => m.muscle).join(', ')} fell short`}
            </span>
          </span>
          <Icon name="chevronRight" />
        </Link>
      )}

      <NextWorkoutCard />

      <section className="card">
        <div className="card-head">
          <h2 className="section-title flush">
            Muscle balance{' '}
            <Help>
              {usual
                ? `Working sets vs your usual week (average of the last ${usual.weeks} weeks).`
                : 'Working sets vs a general weekly target. About 10–20 sets per muscle builds muscle.'}
            </Help>
          </h2>
          <Seg className="mini">
            {(['week', 28] as const).map((r) => (
              <button key={r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>
                {r === 'week' ? 'This week' : 'Month'}
              </button>
            ))}
          </Seg>
        </div>
        <div className="balance">
          {MAJOR_MUSCLES.map((m) => {
            const target = Math.max(1, Math.round((usual ? usual.muscleSets[m] : MUSCLE_TARGETS[m]) * factor));
            const pct = Math.min(1, ms[m] / target);
            const cls = pct >= 1 ? 'good' : pct >= 0.5 ? 'ok' : 'low';
            return (
              <div key={m} className="bal-row">
                <span className="bal-name">{m}</span>
                <div className="bal-track">
                  <div className={`bal-fill ${cls}`} style={{ width: `${Math.max(pct * 100, 2)}%` }} />
                </div>
                <span className="bal-num">
                  {fmtNum(Math.round(ms[m] * 10) / 10)}/{fmtNum(target)}
                </span>
                <span className="bal-last muted">{lt[m] ? relativeDays(lt[m]!) : 'never'}</span>
              </div>
            );
          })}
        </div>
      </section>

      {tips.length > 0 && (
        <section className="card">
          <h2 className="section-title flush">Suggestions</h2>
          <ul className="insights">
            {tips.map((t, i) => (
              <li key={i} className={`insight ${t.tone}`}>
                <div className="insight-title">
                  {t.exerciseId ? <Link to={`/exercises/${t.exerciseId}`}>{t.title}</Link> : t.title}
                </div>
                <div className="muted small">{t.detail}</div>
                {t.muscle && (
                  <Link className="chip insight-link" to={`/discover`} state={{ muscle: t.muscle }}>
                    <Icon name="compass" size={14} /> {t.muscle} exercises
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <div className="card-head">
          <h2 className="section-title flush">Last 12 weeks</h2>
          <Seg className="mini">
            {(['workouts', 'sets', 'volume'] as const).map((k) => (
              <button key={k} className={metric === k ? 'on' : ''} onClick={() => setMetric(k)}>
                {k[0].toUpperCase() + k.slice(1)}
              </button>
            ))}
          </Seg>
        </div>
        <WeeklyBars values={weeks.map((w) => ({ t: w.weekStart, v: metric === 'volume' ? w.volume : w[metric] }))} unit={metric === 'volume' ? unit : ''} />
      </section>

      {trends.length > 0 && (
        <section className="card">
          <h2 className="section-title flush">
            Strength · estimated maxes <Help>Estimated one-rep max from your best set (Epley formula). Tap a lift for details.</Help>
          </h2>
          <ul className="list trends">
            {trends.slice(0, 12).map((t) => (
              <li key={`${t.exercise.id}|${t.variantKey}`}>
                <Link
                  to={`/exercises/${t.exercise.id}${t.variantKey ? `?v=${encodeURIComponent(t.variantKey)}` : ''}`}
                  className="row"
                >
                  <div className="row-main">
                    <div className="row-title">
                      {t.exercise.name}
                      {t.variantKey && <span className="var-tag inline">{variantLabel(t.variant)}</span>}
                    </div>
                    <div className="row-sub">
                      5RM ~{Math.round(repMax(t.currentE1rm, 5))} · 10RM ~{Math.round(repMax(t.currentE1rm, 10))} {unit}
                    </div>
                  </div>
                  <div className="row-meta">
                    <div>
                      <strong>{Math.round(t.bestE1rm)}</strong> {unit}
                    </div>
                    <div className="small">
                      <span className={`status ${STATUS[t.status].cls}`}>{STATUS[t.status].label}</span>
                      {t.change30 != null && (
                        <span className={Math.round(t.change30) > 0 ? 'pos' : Math.round(t.change30) < 0 ? 'neg' : 'muted'}>
                          {' '}
                          {Math.round(t.change30) > 0 ? '+' : ''}
                          {t.change30.toFixed(0)}%
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {prs.length > 0 && (
        <section className="card">
          <h2 className="section-title flush">PRs · last 30 days ({prs.length})</h2>
          <ul className="list">
            {prs.slice(0, 15).map((p) => (
              <li key={p.set.id} className="pr-row">
                <div className="row-main">
                  <div className="row-title">{p.label}</div>
                  <div className="row-sub">{p.kinds.map((k) => PR_LABEL[k]).join(' · ')}</div>
                </div>
                <div className="row-meta">
                  <div>
                    <strong>{fmtNum(p.set.weight)}</strong> {unit} × {fmtNum(p.set.reps)}
                  </div>
                  <div className="muted small">{formatDate(p.date)}</div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function WeeklyBars({ values, unit }: { values: { t: number; v: number }[]; unit: string }) {
  const max = Math.max(1, ...values.map((v) => v.v));
  const W = 340;
  const H = 120;
  const bw = W / values.length;
  const fmt = (v: number) => (v >= 10000 ? `${Math.round(v / 1000)}k` : fmtNum(Math.round(v)));
  return (
    <svg className="bars" viewBox={`0 0 ${W} ${H + 18}`} role="img" aria-label="Weekly chart">
      {values.map((d, i) => {
        const h = (d.v / max) * (H - 16);
        const x = i * bw + 3;
        const current = i === values.length - 1;
        return (
          <g key={d.t}>
            <rect x={x} y={H - h} width={bw - 6} height={Math.max(h, d.v ? 2 : 0)} rx={3} className={current ? 'bar cur' : 'bar'} />
            {d.v > 0 && (
              <text x={x + (bw - 6) / 2} y={H - h - 4} textAnchor="middle" className="axis">
                {fmt(d.v)}
              </text>
            )}
            {(i % 3 === 0 || current) && (
              <text x={x + (bw - 6) / 2} y={H + 14} textAnchor="middle" className="axis">
                {current ? 'now' : new Date(d.t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
              </text>
            )}
          </g>
        );
      })}
      <title>{unit}</title>
    </svg>
  );
}
