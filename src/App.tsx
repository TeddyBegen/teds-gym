import { NavLink, Route, Routes } from 'react-router-dom';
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

export default function App() {
  const active = useLiveQuery(() => db.workouts.filter((w) => w.endedAt == null).count(), []);
  return (
    <div className="app">
      <main className="main">
        <Routes>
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
