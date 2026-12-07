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

export type ThemeName = 'classic' | 'sunset';
export const THEMES: { key: ThemeName; label: string; color: string }[] = [
  { key: 'classic', label: 'Classic', color: '#0f1115' },
  { key: 'sunset', label: 'Sunset', color: '#170d2b' },
];

/** Applies a theme to the page. Also remembered locally so the next launch starts in it without a flash. */
export function applyTheme(theme: ThemeName) {
  document.documentElement.dataset.theme = theme;
  const color = THEMES.find((t) => t.key === theme)?.color ?? THEMES[0].color;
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
