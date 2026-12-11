import { useEffect, type CSSProperties } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './lib/db';
import WorkoutPage from './pages/WorkoutPage';
import ExercisesPage from './pages/ExercisesPage';
import ExerciseDetailPage from './pages/ExerciseDetailPage';
import HistoryPage from './pages/HistoryPage';
import HistoryDetailPage from './pages/HistoryDetailPage';
import SettingsPage from './pages/SettingsPage';
import DiscoverPage from './pages/DiscoverPage';
import StatsPage from './pages/StatsPage';
import ReportPage from './pages/ReportPage';
import { Icon } from './components/Icon';
import { applyTheme, useSettings } from './lib/settings';

const TABS = [
  ['/', 'dumbbell', 'Workout'],
  ['/exercises', 'list', 'Exercises'],
  ['/history', 'calendar', 'History'],
  ['/stats', 'chart', 'Stats'],
  ['/settings', 'settings', 'Settings'],
] as const;

// Same matching as NavLink: exact for "/", otherwise the path or any sub-path.
const tabIndex = (path: string) =>
  TABS.findIndex(([to]) => (to === '/' ? path === '/' : path === to || path.startsWith(to + '/')));

export default function App() {
  const active = useLiveQuery(() => db.workouts.filter((w) => w.endedAt == null).count(), []);
  const location = useLocation();
  const tab = tabIndex(location.pathname);
  const { animations, theme } = useSettings();
  const settingsLoaded = useLiveQuery(() => db.settings.count(), []) !== undefined;
  useEffect(() => {
    document.documentElement.dataset.motion = animations ? 'on' : 'off';
  }, [animations]);
  // Wait for settings to load so the saved theme isn't briefly replaced by the default.
  useEffect(() => {
    if (!settingsLoaded) return;
    applyTheme(theme);
    if (theme !== 'auto') return;
    // Follow the time of day: check every minute and when the app comes back to the front.
    const update = () => applyTheme('auto');
    const timer = setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [theme, settingsLoaded]);
  return (
    <div className="app">
      <main className="main">
        <div key={location.pathname} className="route">
          <Routes location={location}>
            <Route path="/" element={<WorkoutPage />} />
            <Route path="/exercises" element={<ExercisesPage />} />
            <Route path="/exercises/:id" element={<ExerciseDetailPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/history/:id" element={<HistoryDetailPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/discover" element={<DiscoverPage />} />
            <Route path="/stats" element={<StatsPage />} />
            <Route path="/report" element={<ReportPage />} />
          </Routes>
        </div>
      </main>
      <nav className="tabbar" style={{ '--tab': tab } as CSSProperties}>
        {tab >= 0 && <i className="tab-pill" aria-hidden />}
        {TABS.map(([to, icon, label]) => (
          <NavLink key={to} to={to} end={to === '/'}>
            <Icon name={icon} />
            <span>{label}</span>
            {to === '/' && !!active && <i className="dot" />}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
