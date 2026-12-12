import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';

export interface Settings {
  unit: 'kg' | 'lb';
  restSeconds: number;
  youtubeApiKey: string;
  /** weekStart of the last weekly report the user opened */
  reportSeen: number;
  /** When a backup file was last saved outside the app */
  lastBackupAt: number;
  backupEvery: 'workout' | 'week' | 'off';
  backupSnoozeUntil: number;
  theme: ThemeName;
  /** Vibrate on button presses and achievements. */
  haptics: boolean;
}

export type ThemeName = 'light' | 'dark' | 'glass';
/**
 * `color` is the phone's status bar colour.
 * `main` (background, surface, text) and `accent` are shown in the theme picker; keep them in step with styles.css.
 */
export const THEMES: { key: ThemeName; label: string; color: string; main: string[]; accent: string[] }[] = [
  { key: 'dark', label: 'Dark', color: '#0a0d18', main: ['#0a0d18', '#1c2238', '#e9ecff'], accent: ['#7aa2ff'] },
  { key: 'light', label: 'Light', color: '#f4f5fa', main: ['#f4f5fa', '#ffffff', '#12162b'], accent: ['#2f5fd0'] },
  { key: 'glass', label: 'Liquid Glass', color: '#0b0b16', main: ['#0b0b16', '#5e5ce6', '#ffffff'], accent: ['#4aa3ff'] },
];

/** Older builds stored themes that no longer exist (and 'auto'); map them to the nearest one. */
const RETIRED: Record<string, ThemeName> = { auto: 'dark', classic: 'dark', dawn: 'dark', sunset: 'dark', dusk: 'dark', sunrise: 'light', midday: 'light' };
export function normalizeTheme(t: unknown): ThemeName {
  if (THEMES.some((x) => x.key === t)) return t as ThemeName;
  return (typeof t === 'string' && RETIRED[t]) || 'dark';
}

/** Applies a theme to the page. Also remembered locally so the next launch starts in it without a flash. */
export function applyTheme(choice: ThemeName) {
  const theme = normalizeTheme(choice);
  const t = THEMES.find((x) => x.key === theme) ?? THEMES[0];
  const root = document.documentElement;
  root.dataset.theme = t.key;
  // Only the glass theme paints a backdrop behind the page.
  if (t.key === 'glass') root.dataset.sky = '';
  else delete root.dataset.sky;
  const color = t.color;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  try {
    localStorage.setItem('theme', choice);
  } catch {
    /* private mode etc. */
  }
}

export function savedTheme(): ThemeName {
  try {
    return normalizeTheme(localStorage.getItem('theme'));
  } catch {
    /* ignore */
  }
  return 'dark';
}

export const DEFAULT_SETTINGS: Settings = {
  unit: 'kg',
  restSeconds: 90,
  youtubeApiKey: '',
  reportSeen: 0,
  lastBackupAt: 0,
  backupEvery: 'week',
  backupSnoozeUntil: 0,
  theme: 'dark',
  haptics: true,
};

export function useSettings(): Settings {
  const rows = useLiveQuery(() => db.settings.toArray(), []);
  const s: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows ?? []) s[r.key] = r.value;
  s.theme = normalizeTheme(s.theme);
  return s as unknown as Settings;
}

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  return db.settings.put({ key, value });
}
