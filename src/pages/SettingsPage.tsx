import { useRef, useState } from 'react';
import { exportBackup, importBackup } from '../lib/backup';
import { setSetting, useSettings } from '../lib/settings';
import { isIOS, isStandalone } from '../lib/device';
import { searchYouTubeShorts } from '../lib/video';
import { DEFAULT_BAR } from '../lib/progression';
import { NumInput } from '../components/NumInput';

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

  async function doExport() {
    const blob = await exportBackup();
    const name = `teds-gym-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([blob], name, { type: 'application/json' });
    // On iPhone the share sheet lets you save to Files / iCloud Drive or AirDrop it.
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "Ted's Gym backup" });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function doImport(file: File) {
    if (!confirm('Importing replaces all exercises and workouts on this device. Continue?')) return;
    try {
      const r = await importBackup(file);
      setMsg(`Imported ${r.exercises} exercises, ${r.workouts} workouts and ${r.sets} sets.`);
    } catch (e) {
      setMsg((e as Error).message);
    }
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

      <section className="card form">
        <h2 className="section-title flush">Backup</h2>
        <p className="muted small">
          All data lives on this device (in the browser). Export a backup now and then, and use it to move to a new phone.
        </p>
        <div className="btn-row">
          <button className="btn" onClick={doExport}>
            Export backup
          </button>
          <button className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
            Import backup
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) doImport(f);
            e.target.value = '';
          }}
        />
        {msg && <p className="small">{msg}</p>}
      </section>

      <p className="muted small center">
        Ted's Gym · iPhone: Safari → Share → “Add to Home Screen”.
      </p>
    </div>
  );
}
