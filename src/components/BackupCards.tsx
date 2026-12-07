import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { importBackup, saveBackupFile } from '../lib/backup';
import { setSetting, useSettings } from '../lib/settings';
import { relativeDays } from '../lib/format';
import { Icon } from './Icon';

const DAY = 86400000;

/** Nudge to save a backup to Files when there are workouts that aren't backed up yet. */
export function BackupReminder() {
  const s = useSettings();
  const newest = useLiveQuery(async () => {
    const ws = await db.workouts.toArray();
    return Math.max(0, ...ws.filter((w) => w.endedAt).map((w) => w.endedAt!));
  }, []);
  const [busy, setBusy] = useState(false);
  if (newest === undefined || s.backupEvery === 'off' || !newest) return null;
  const now = Date.now();
  const unsaved = newest > s.lastBackupAt;
  const due = s.backupEvery === 'workout' || now - s.lastBackupAt > 7 * DAY;
  if (!unsaved || !due || now < s.backupSnoozeUntil) return null;

  return (
    <section className="card backup-card">
      <div className="backup-head">
        <span className="report-emoji">💾</span>
        <div>
          <strong>Back up your workouts</strong>
          <div className="muted small">
            {s.lastBackupAt ? `Last backup ${relativeDays(s.lastBackupAt)}.` : 'No backup saved yet.'} Saving to <b>Files</b> keeps your
            history safe even if the app is removed.
          </div>
        </div>
      </div>
      <div className="btn-row">
        <button
          className="btn btn-accent"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await saveBackupFile().finally(() => setBusy(false));
          }}
        >
          <Icon name="check" size={16} /> Save backup
        </button>
        <button className="btn btn-ghost" onClick={() => setSetting('backupSnoozeUntil', now + DAY)}>
          Later
        </button>
      </div>
    </section>
  );
}

/** On a fresh install (no history), offer to restore from a saved backup file. */
export function RestoreCard() {
  const count = useLiveQuery(() => db.workouts.count(), []);
  const ref = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  if (count !== 0) return null;
  return (
    <section className="card restore-card">
      <strong>Reinstalled or new phone?</strong>
      <p className="muted small">Restore your history from a Ted's Gym backup file (e.g. TedsGym-backup.json in Files).</p>
      <button className="btn" onClick={() => ref.current?.click()}>
        Restore from backup
      </button>
      <input
        ref={ref}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            const r = await importBackup(f);
            setMsg(`Restored ${r.workouts} workouts and ${r.exercises} exercises.`);
          } catch (err) {
            setMsg((err as Error).message);
          }
        }}
      />
      {msg && <p className="small">{msg}</p>}
    </section>
  );
}
