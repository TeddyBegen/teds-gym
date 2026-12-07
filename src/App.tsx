import { useEffect } from 'react';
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

export default function App() {
  const active = useLiveQuery(() => db.workouts.filter((w) => w.endedAt == null).count(), []);
  const location = useLocation();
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
      <nav className="tabbar">
        <NavLink to="/" end>
          <Icon name="dumbbell" />
          <span>Workout</span>
          {!!active && <i className="dot" />}
        </NavLink>
        <NavLink to="/exercises">
          <Icon name="list" />
          <span>Exercises</span>
        </NavLink>
        <NavLink to="/history">
          <Icon name="calendar" />
          <span>History</span>
        </NavLink>
        <NavLink to="/stats">
          <Icon name="chart" />
          <span>Stats</span>
        </NavLink>
        <NavLink to="/settings">
          <Icon name="settings" />
          <span>Settings</span>
        </NavLink>
      </nav>
    </div>
  );
}
