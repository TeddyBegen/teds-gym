import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';

export interface Settings {
  unit: 'kg' | 'lb';
  restSeconds: number;
  youtubeApiKey: string;
  /** Barbell weight for the plate calculator; null = 20 kg / 45 lb. */
  barWeight: number | null;
  /** weekStart of the last weekly report the user opened */
  reportSeen: number;
  /** When a backup file was last saved outside the app */
  lastBackupAt: number;
  backupEvery: 'workout' | 'week' | 'off';
  backupSnoozeUntil: number;
  /** Confetti, transitions and other motion. The OS Reduce Motion setting also turns them off. */
  animations: boolean;
  theme: ThemeChoice;
}

export type ThemeName = 'classic' | 'glass' | 'dawn' | 'sunrise' | 'midday' | 'sunset' | 'dusk';
/**
 * `color` is the top of the sky, used for the phone's status bar.
 * `main` (background, surface, text) and `accent` are shown in the theme picker; keep them in step with styles.css.
 */
export const THEMES: { key: ThemeName; label: string; color: string; main: string[]; accent: string[] }[] = [
  { key: 'classic', label: 'Classic (dark)', color: '#000000', main: ['#000000', '#2c2c2e', '#ffffff'], accent: ['#ff9f0a'] },
  { key: 'glass', label: 'Liquid Glass', color: '#0b0b16', main: ['#0b0b16', '#5e5ce6', '#ffffff'], accent: ['#4aa3ff', '#0a7aff'] },
  { key: 'dawn', label: 'Dawn', color: '#0b1026', main: ['#0b1026', '#4a3f7a', '#eef0ff'], accent: ['#ffd1dc', '#f4a6b8', '#b79cff'] },
  { key: 'sunrise', label: 'Sunrise', color: '#ffd6a5', main: ['#fff1e0', '#ffd6a5', '#2b1a12'], accent: ['#ff9a3c', '#f2662c', '#e84a6f'] },
  { key: 'midday', label: 'Midday', color: '#5fb4ff', main: ['#eaf6ff', '#5fb4ff', '#0e2236'], accent: ['#ffd166', '#ffb703', '#fb8500'] },
  { key: 'sunset', label: 'Sunset', color: '#170d2b', main: ['#170d2b', '#6b1f5c', '#fff3ec'], accent: ['#ffb347', '#ff7f50', '#ff4f81'] },
  { key: 'dusk', label: 'Dusk', color: '#05070f', main: ['#05070f', '#1d2457', '#e9ecff'], accent: ['#9be7ff', '#7aa2ff', '#a78bfa'] },
];

/** A fixed theme, or 'auto' to follow the time of day. */
export type ThemeChoice = ThemeName | 'auto';

/** Sky themes by local hour, used by the 'auto' theme: [first hour, theme]. */
export const THEME_SCHEDULE: [number, ThemeName][] = [
  [5, 'dawn'],
  [7, 'sunrise'],
  [10, 'midday'],
  [16, 'sunset'],
  [19, 'dusk'],
];

/** The sky theme for a moment in local time. */
export function themeForTime(d: Date = new Date()): ThemeName {
  const h = d.getHours();
  let theme: ThemeName = 'dusk'; // before 05:00 it's still the night before
  for (const [from, t] of THEME_SCHEDULE) if (h >= from) theme = t;
  return theme;
}

export function resolveTheme(choice: ThemeChoice, now: Date = new Date()): ThemeName {
  return choice === 'auto' ? themeForTime(now) : choice;
}

/** Applies a theme to the page. Also remembered locally so the next launch starts in it without a flash. */
export function applyTheme(choice: ThemeChoice) {
  const theme = resolveTheme(choice);
  const t = THEMES.find((x) => x.key === theme) ?? THEMES[0];
  const root = document.documentElement;
  root.dataset.theme = t.key;
  if (t.key === 'classic') delete root.dataset.sky;
  else root.dataset.sky = '';
  const color = t.color;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  try {
    localStorage.setItem('theme', choice);
  } catch {
    /* private mode etc. */
  }
}

export function savedTheme(): ThemeChoice {
  try {
    const t = localStorage.getItem('theme');
    if (t === 'auto' || THEMES.some((x) => x.key === t)) return t as ThemeChoice;
  } catch {
    /* ignore */
  }
  return 'auto';
}

export const DEFAULT_SETTINGS: Settings = {
  unit: 'kg',
  restSeconds: 90,
  youtubeApiKey: '',
  barWeight: null,
  reportSeen: 0,
  lastBackupAt: 0,
  backupEvery: 'week',
  backupSnoozeUntil: 0,
  animations: true,
  theme: 'auto',
};

export function useSettings(): Settings {
  const rows = useLiveQuery(() => db.settings.toArray(), []);
  const s: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows ?? []) s[r.key] = r.value;
  return s as unknown as Settings;
}

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  return db.settings.put({ key, value });
}
