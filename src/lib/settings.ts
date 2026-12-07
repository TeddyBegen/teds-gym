import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';

export interface Settings {
  unit: 'kg' | 'lb';
  restSeconds: number;
  youtubeApiKey: string;
}

export const DEFAULT_SETTINGS: Settings = {
  unit: 'kg',
  restSeconds: 90,
  youtubeApiKey: '',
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
