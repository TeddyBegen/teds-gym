# Ted's Gym 🏋️

A fast, no-nonsense workout logger focused on what matters at the gym: **exercises, sets, reps and weight** — and seeing exactly what you lifted last time.

Runs as an installable web app (PWA) on your phone. Works offline. All data stays on your device.

## Features

- **Workout sessions with a running timer** – start a workout, add exercises, tick off sets. Total time, sets and volume are saved per session.
- **"What did I lift last time?"** – every exercise shows your last session (`Last 3 days ago: 80×8, 80×8, 80×6`), and each set row has a *Previous* column you can tap to copy.
- **Progressive overload, built in per exercise** – every exercise has a rep range and weight step (defaults by equipment, editable). When you add it to a workout, sets are pre-filled with the next target: hit the top of the range on every set → more weight; otherwise → one more rep; stalled 3 sessions → ~10% deload. Pyramid/back-off sets keep their weights.
- **Personal records** – 🏆 on any set that beats your heaviest weight, best estimated 1RM, or most reps at that weight, with a pop-up when it happens.
- **Plate calculator** – barbell exercises show which plates to load per side (bar weight in Settings).
- **Notes & effort** – a note per exercise per workout (shown next time), plus an optional per-set note and RPE (tap the set number).
- **Smart pre-fill** – adding an exercise pre-fills the sets from last time, so you just adjust and tick.
- **Rest timer** – starts automatically when you complete a set (configurable; beeps on iPhone, vibrates on Android).
- **Warm-up sets** – tap the set number to mark a set as warm-up (excluded from PRs and volume).
- **Exercise history & progress** – per-exercise history table, heaviest set, best estimated 1RM, and a progress chart (top weight / est. 1RM / volume).
- **Example videos** – attach YouTube Shorts or Instagram Reels to any exercise and watch them inline, right from the workout screen (▶ button).
  - Optional in-app **YouTube Shorts search** with a free YouTube Data API key (Settings).
  - Or tap *YouTube* / *Instagram* to search there, then paste the link back.
- **Discover** – search 130+ exercises (or anything you type), watch quick demo Shorts or longer *explained* tutorials, then add the exercise to your list or ★ favorites with one tap — the chosen video is saved with it.
- **Favorites** – starred exercises sit at the top of your list and the workout picker, with a ★ Favorites filter.
- **Stats** – workouts per week, streak, average session, weekly chart (workouts/sets/volume), muscle balance vs weekly set targets, estimated 1RM/5RM/10RM per lift with progressing/stalled status, and recent PRs.
- **Suggestions** – flags neglected muscle groups, push/pull and upper/lower imbalance, stalled lifts, and training frequency.
- **Weekly report** – after each week (Mon–Sun): workouts/sets/time vs your usual week, improvements (est. 1RM gains, PRs), every muscle group compared with *your own* usual sets and frequency (e.g. "Triceps: hit 1× (usually 2×)"), plus a breakdown by muscle head (triceps long/lateral/medial, biceps long/short/brachialis, front/side/rear delts, upper/mid/lower chest, lats/upper back, quads/hamstrings/calves…).
- **Plan for next week** – your usual sessions repeated; if everything was hit, nothing changes. If a muscle fell short, exercises for its least-trained heads are added to the session where it fits (missed triceps on arm day → overhead extensions on arm day).
- **Carry-over into workouts** – start an arm workout and last week's missed triceps work is recommended right there, with exercises for the head to prioritise. It disappears once covered.
- **Suggested next workout** – for new users without a week of history yet, picks the most neglected muscle groups (skipping ones still recovering) and exercises to hit them, favoring your favorites and lifts you already do. One tap to start it.
- **Repeat a recent workout** – one tap to start a new session with the same exercises.
- **History** – all workouts grouped by month, with duration and every set. Past workouts can be edited.
- **Local storage & backups** – everything stays on the phone (no cloud). Automatic in-app snapshots (daily, after each workout, before deletes/restores) let you undo mistakes; a reminder nudges you to save `TedsGym-backup.json` to Files, and a fresh install offers to restore it. Restoring from a file shows a preview and can **merge** (keeps what's on the phone; exercises are matched by name, so a new phone doesn't get duplicates) or **replace**. If Files is awkward, *Copy as text* / *Paste backup text* works through Notes.
- **Import from RepCount** – export to Excel (CSV) in RepCount, then **Settings → Import from RepCount**. Importing a newer export later doesn't create duplicates.
- **Celebrations** – sets pop when ticked, PRs fire confetti, the rest timer counts down and shouts GO, and finishing a workout shows a trophy screen with your stats and new records. Can be turned off in Settings (and respects Reduce Motion).
- kg or lb.

## Install on iPhone

1. Open the GitHub Pages URL in **Safari** on your iPhone.
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. Launch *Ted's Gym* from the home screen. It runs full-screen, works offline and keeps the screen awake during a workout.

> Always use it from the home-screen icon: Safari can clear data for websites you haven't opened in a while, but home-screen apps are exempt. Data is stored on the phone (IndexedDB). Removing the home-screen app deletes its data, including in-app snapshots, so keep a Files backup: **Settings → Backup & storage → Save backup → Save to Files**, choosing the same folder each time to replace the previous file. The app reminds you weekly (or after every workout, or never).

> **One-tap iCloud backups:** create a Shortcut named *Save Ted's Gym backup*. Turn on *Show in Share Sheet* with Files as the input. Add one *Save File* action with *Ask Where to Save* off, the folder set to `iCloud Drive/Ted's Gym`, and *Overwrite If File Exists* on. Then tap **Save backup** and pick that Shortcut. Step-by-step instructions are in **Settings → Backup & storage**.

Also works on Android (Chrome → ⋮ → Install app) and desktop browsers.

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # logic tests (vitest + fake-indexeddb)
npm run build
```

Tech: React + TypeScript + Vite, Dexie (IndexedDB), vite-plugin-pwa. Pushing to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml`.

## YouTube API key (optional)

With a key, opening an exercise that has no video automatically finds a YouTube Short and saves it (one search per exercise, then it's stored).

1. Go to <https://console.cloud.google.com/>, create a project, and enable **YouTube Data API v3**.
2. *APIs & Services → Credentials → Create credentials → API key*.
3. Restrict the key: *Application restrictions → Websites* → `https://teddybegen.github.io/*`; *API restrictions → YouTube Data API v3*.
4. Paste it in the app under **Settings → YouTube search** and tap **Test key**. It's stored only on your device and never included in backups.

Free quota is 10,000 units/day; a search costs 100, so ~100 searches a day — far more than needed.
