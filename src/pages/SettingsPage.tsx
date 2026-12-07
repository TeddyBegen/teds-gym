import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  copyBackupText,
  ensurePersistent,
  importBackup,
  listSnapshots,
  parseBackup,
  restoreSnapshot,
  saveBackupFile,
  useBackupFile,
  BACKUP_FILENAME,
  type BackupData,
} from '../lib/backup';
import { Sheet } from '../components/Sheet';
import { formatDate, relativeDays } from '../lib/format';
import { resolveTheme, setSetting, THEME_SCHEDULE, THEMES, useSettings, type ThemeChoice } from '../lib/settings';
import { isIOS, isStandalone } from '../lib/device';
import { searchYouTubeShorts } from '../lib/video';
import { DEFAULT_BAR } from '../lib/progression';
import { NumInput } from '../components/NumInput';
import { generateDemoData } from '../lib/demo';

const themeLabel = (key: string) => THEMES.find((t) => t.key === key)?.label ?? key;

export default function SettingsPage() {
  const s = useSettings();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const [keyStatus, setKeyStatus] = useState('');

  async function testKey() {
    setKeyStatus('Testing…');
    try {
      const r = await searchYouTubeShorts('bench press', s.youtubeApiKey);
      setKeyStatus(`✅ Works! Found ${r.length} videos. Exercises without a video will now get one automatically.`);
    } catch (e) {
      setKeyStatus(`❌ ${(e as Error).message}`);
    }
  }

  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => {
    ensurePersistent().then(setPersisted);
  }, []);
  const snapshots = useLiveQuery(() => listSnapshots(), [msg]);

  // Prepared ahead of time: iOS only opens the share sheet if it's called straight from the tap.
  const file = useBackupFile();
  const [pending, setPending] = useState<{ data: BackupData; name: string } | null>(null);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');

  function doExport() {
    if (!file) return;
    setMsg('');
    void saveBackupFile(file).then((r) => {
      if (r === 'saved') setMsg('Backup saved ✓');
      if (r === 'failed') setMsg("The share sheet didn't open. Try again, or tap “Copy as text” and paste it into Notes.");
    });
  }

  async function doCopy() {
    if (!file) return;
    try {
      await copyBackupText(file);
      setMsg('Backup copied ✓ Paste it into a note or message to keep it safe.');
    } catch {
      setMsg("Couldn't access the clipboard.");
    }
  }

  function choose(text: string, name: string) {
    try {
      setPending({ data: parseBackup(text), name });
      setMsg('');
      return true;
    } catch (e) {
      setMsg((e as Error).message);
      return false;
    }
  }

  async function doRestore(id: number, when: number) {
    if (!confirm(`Restore everything to how it was ${formatDate(when, { withTime: true })}? Your current data is snapshotted first, so this can be undone.`)) return;
    try {
      const r = await restoreSnapshot(id);
      setMsg(`Restored ${r.workouts} workouts.`);
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  async function doImport(mode: 'merge' | 'replace') {
    if (!pending) return;
    if (mode === 'replace' && !confirm('Replace all exercises and workouts on this phone with the backup? A snapshot of the current data is kept, so this can be undone.'))
      return;
    try {
      const r = await importBackup(pending.data, mode);
      setMsg(
        `Restored ${r.workouts} workouts and ${r.sets} sets ✓` +
          (r.skipped ? ` (skipped ${r.skipped} unfinished workout because one is in progress here)` : ''),
      );
    } catch (e) {
      setMsg(`Restore failed: ${(e as Error).message}`);
    }
    setPending(null);
  }

  return (
    <div className="page">
      <h1>Settings</h1>

      {isIOS && !isStandalone && (
        <section className="card install-hint">
          <strong>Install on your iPhone</strong>
          <p className="small">
            Tap the <b>Share</b> button in Safari, then <b>Add to Home Screen</b>. It then opens full-screen like a normal
            app, works offline, and Safari won't clear your workout data.
          </p>
        </section>
      )}

      <section className="card form">
        <label>
          Theme
          <div className="theme-pick">
            <select value={s.theme} onChange={(e) => setSetting('theme', e.target.value as ThemeChoice)}>
              <option value="auto">Auto (time of day)</option>
              {THEMES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
            <span className={`theme-preview sw-${resolveTheme(s.theme)}`} aria-hidden />
          </div>
          {s.theme === 'auto' && (
            <span className="small muted">
              Now {themeLabel(resolveTheme(s.theme))}.{' '}
              {THEME_SCHEDULE.map(([h, t]) => `${themeLabel(t)} ${String(h).padStart(2, '0')}:00`).join(', ')}.
            </span>
          )}
        </label>
        <label>
          Weight unit
          <div className="seg">
            {(['kg', 'lb'] as const).map((u) => (
              <button key={u} className={s.unit === u ? 'on' : ''} onClick={() => setSetting('unit', u)}>
                {u}
              </button>
            ))}
          </div>
        </label>
        <label>
          Barbell weight (plate calculator)
          <NumInput
            value={s.barWeight}
            placeholder={`${DEFAULT_BAR[s.unit]} ${s.unit}`}
            onCommit={(v) => setSetting('barWeight', v)}
          />
        </label>
        <label>
          Rest timer after each set
          <select value={s.restSeconds} onChange={(e) => setSetting('restSeconds', Number(e.target.value))}>
            <option value={0}>Off</option>
            {[30, 45, 60, 90, 120, 150, 180, 240, 300].map((v) => (
              <option key={v} value={v}>
                {Math.floor(v / 60)}:{String(v % 60).padStart(2, '0')}
              </option>
            ))}
          </select>
        </label>
        <label>
          Fun animations
          <div className="seg">
            {[true, false].map((on) => (
              <button key={String(on)} className={s.animations === on ? 'on' : ''} onClick={() => setSetting('animations', on)}>
                {on ? 'On 🎉' : 'Off'}
              </button>
            ))}
          </div>
        </label>
      </section>

      <section className="card form">
        <h2 className="section-title flush">YouTube search</h2>
        <p className="muted small">
          Optional. With a free YouTube Data API v3 key the app automatically finds a form video (YouTube Short) for each exercise, and you can search for others without leaving the app. Create one in
          the{' '}
          <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noreferrer">
            Google Cloud console
          </a>{' '}
          (enable “YouTube Data API v3”, then Credentials → Create API key). The key is stored only on this device. Without
          a key you can still open YouTube/Instagram and paste a link back.
        </p>
        <input
          type="password"
          autoComplete="off"
          placeholder="AIza…"
          value={s.youtubeApiKey}
          onChange={(e) => {
            setKeyStatus('');
            setSetting('youtubeApiKey', e.target.value.trim());
          }}
        />
        {s.youtubeApiKey && (
          <button className="btn" onClick={testKey}>
            Test key
          </button>
        )}
        {keyStatus && <p className="small">{keyStatus}</p>}
      </section>

      {import.meta.env.DEV && (
        <section className="card form">
          <h2 className="section-title flush">Demo data (dev only)</h2>
          <p className="muted small">
            Fills this browser with 2 weeks of history: 10 sessions that follow the suggested workouts and progression.
            Replaces the data here (a snapshot is taken first). The live app on your phone isn't affected.
          </p>
          <button
            className="btn btn-ghost"
            onClick={async () => {
              if (!confirm('Replace the data in this browser with demo data?')) return;
              const d = generateDemoData();
              await importBackup({ app: 'teds-gym', version: 1, exportedAt: new Date().toISOString(), settings: [], ...d }, 'replace');
              setMsg('Demo data loaded ✓');
            }}
          >
            Load demo data
          </button>
        </section>
      )}

      <section className="card form" id="backup">
        <h2 className="section-title flush">Backup & storage</h2>
        <div className="storage-status">
          <span className={`dot-status ${persisted ? 'good' : 'warn'}`} />
          <span className="small">
            {persisted
              ? 'Data is stored permanently on this phone. The browser won\'t clear it.'
              : persisted === false
                ? 'Data is on this phone, but not yet marked permanent. Open the app from the home-screen icon (not Safari) to protect it.'
                : 'Data is stored on this phone.'}
          </span>
        </div>
        <p className="muted small">
          Removing the app from your home screen deletes its data. A backup file saved in <b>Files</b> (On My iPhone or iCloud
          Drive) survives that. Tap <b>Save backup → Save to Files</b> and choose the same folder each time to replace the
          previous <code>{BACKUP_FILENAME}</code>.
        </p>
        <div className="muted small">
          Last backup: <strong>{s.lastBackupAt ? `${relativeDays(s.lastBackupAt)} (${formatDate(s.lastBackupAt, { withTime: true })})` : 'never'}</strong>
        </div>
        <div className="btn-row">
          <button className="btn btn-accent" onClick={doExport} disabled={!file}>
            Save backup
          </button>
          <button className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
            Restore from file
          </button>
        </div>
        <div className="btn-row">
          <button className="btn btn-small btn-text" onClick={doCopy} disabled={!file}>
            Copy as text
          </button>
          <button className="btn btn-small btn-text" onClick={() => setPasting(true)}>
            Paste backup text
          </button>
        </div>
        <details className="howto">
          <summary>One-tap backups to iCloud Drive (iPhone Shortcut)</summary>
          <p className="muted small">Set this up once. After that, back up with one tap and no folder picking.</p>
          <ol className="small">
            <li>
              Open the <b>Shortcuts</b> app → <b>+</b> and name it <b>Save Ted's Gym backup</b>.
            </li>
            <li>
              Tap <b>ⓘ</b> (or the name at the top) → turn on <b>Show in Share Sheet</b>. Set the share sheet input to <b>Files</b>.
            </li>
            <li>
              Add the action <b>Save File</b>. Tap its <b>›</b> to expand it and turn <b>Ask Where to Save</b> off. Tap the folder
              and pick <b>iCloud Drive</b>, then make a new folder called <b>Ted's Gym</b>. Turn <b>Overwrite If File Exists</b> on.
            </li>
            <li>Tap <b>Done</b>.</li>
          </ol>
          <p className="muted small">
            To back up, tap <b>Save backup</b> and pick <b>Save Ted's Gym backup</b> from the share sheet. To put it at the top
            of the share sheet, scroll to the end of the app row, tap <b>More → Edit</b> and add it to Favorites.
            Each backup replaces <code>{BACKUP_FILENAME}</code> in iCloud Drive/Ted's Gym. To restore, tap <b>Restore from
            file</b> and open that file.
          </p>
        </details>
        <label>
          Remind me to back up
          <div className="seg">
            {(
              [
                ['workout', 'After workouts'],
                ['week', 'Weekly'],
                ['off', 'Never'],
              ] as const
            ).map(([k, label]) => (
              <button key={k} className={s.backupEvery === k ? 'on' : ''} onClick={() => setSetting('backupEvery', k)}>
                {label}
              </button>
            ))}
          </div>
        </label>
        <input
          ref={fileRef}
          type="file"
          hidden
          onChange={async (e) => {
            // No `accept` filter: iOS greys out backup files in the Files picker when it's set.
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) choose(await f.text(), f.name);
          }}
        />
        {msg && <p className="small">{msg}</p>}

        <h3 className="section-title flush">Automatic snapshots</h3>
        <p className="muted small">
          The app keeps its own copies (daily, after each workout, and before any restore) so you can undo mistakes like a
          deleted workout. These live inside the app, so they don't replace a Files backup.
        </p>
        {snapshots?.length ? (
          <ul className="list snapshots">
            {snapshots.map((sn) => (
              <li key={sn.id} className="snap-row">
                <div className="row-main">
                  <div className="row-title">{formatDate(sn.createdAt, { withTime: true })}</div>
                  <div className="row-sub">
                    {sn.reason} · {sn.workouts} workouts
                  </div>
                </div>
                <button className="chip" onClick={() => doRestore(sn.id!, sn.createdAt)}>
                  Restore
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">No snapshots yet. The first one is made after your first workout.</p>
        )}
      </section>

      <p className="muted small center">
        Ted's Gym · iPhone: Safari → Share → “Add to Home Screen”.
      </p>

      <Sheet open={!!pending} onClose={() => setPending(null)} title="Restore backup">
        {pending && (
          <>
            <p className="small muted">
              {pending.name}
              {pending.data.exportedAt && ` · saved ${formatDate(new Date(pending.data.exportedAt).getTime(), { withTime: true })}`}
            </p>
            <div className="kpis three">
              <div className="kpi">
                <div className="kpi-val">{pending.data.workouts.filter((w) => w.endedAt).length}</div>
                <div className="kpi-label">workouts</div>
              </div>
              <div className="kpi">
                <div className="kpi-val">{pending.data.sets.length}</div>
                <div className="kpi-label">sets</div>
              </div>
              <div className="kpi">
                <div className="kpi-val">{pending.data.exercises.length}</div>
                <div className="kpi-label">exercises</div>
              </div>
            </div>
            <button className="btn btn-accent btn-block" onClick={() => doImport('merge')}>
              Merge with this phone
            </button>
            <p className="small muted">
              Keeps everything already here and adds the backup's history. Exercises with the same name are combined.
            </p>
            <button className="btn btn-block btn-ghost danger" onClick={() => doImport('replace')}>
              Replace everything
            </button>
            <p className="small muted">Makes this phone exactly like the backup. A snapshot is kept, so it can be undone.</p>
          </>
        )}
      </Sheet>

      <Sheet open={pasting} onClose={() => setPasting(false)} title="Paste backup text">
        <textarea
          className="paste-box"
          placeholder='{"app":"teds-gym", …}'
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
        />
        <button
          className="btn btn-accent btn-block"
          disabled={!pasted.trim()}
          onClick={() => {
            if (choose(pasted, 'Pasted backup')) {
              setPasting(false);
              setPasted('');
            }
          }}
        >
          Continue
        </button>
      </Sheet>
    </div>
  );
}
