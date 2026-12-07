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
  theme: ThemeName;
}

export type ThemeName = 'classic' | 'dawn' | 'sunrise' | 'midday' | 'sunset' | 'dusk';
/** `color` is the top of the sky, used for the phone's status bar. */
export const THEMES: { key: ThemeName; label: string; color: string }[] = [
  { key: 'classic', label: 'Classic (dark)', color: '#0f1115' },
  { key: 'dawn', label: 'Dawn', color: '#0b1026' },
  { key: 'sunrise', label: 'Sunrise', color: '#ffd6a5' },
  { key: 'midday', label: 'Midday', color: '#5fb4ff' },
  { key: 'sunset', label: 'Sunset', color: '#170d2b' },
  { key: 'dusk', label: 'Dusk', color: '#05070f' },
];

/** Applies a theme to the page. Also remembered locally so the next launch starts in it without a flash. */
export function applyTheme(theme: ThemeName) {
  const t = THEMES.find((x) => x.key === theme) ?? THEMES[0];
  const root = document.documentElement;
  root.dataset.theme = t.key;
  if (t.key === 'classic') delete root.dataset.sky;
  else root.dataset.sky = '';
  const color = t.color;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  try {
    localStorage.setItem('theme', theme);
  } catch {
    /* private mode etc. */
  }
}

export function savedTheme(): ThemeName {
  try {
    const t = localStorage.getItem('theme');
    if (THEMES.some((x) => x.key === t)) return t as ThemeName;
  } catch {
    /* ignore */
  }
  return 'classic';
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
  theme: 'classic',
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
