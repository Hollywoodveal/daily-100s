# Daily 100s

Offline-first PWA tracker for the daily challenge: 100 push-ups, 100 squats and
100 crunches a day. Rings with celebrations, set logging, a tap and motion rep
counter, auto rest timer with sounds, streak flame, a year heatmap, weekly recap,
share cards, badges, a 30-day challenge, max-rep tests, measurements, recovery
notes, light and dark themes, optional sync across devices, push reminders, and
CSV export plus JSON backup and restore.

Also: a first-run welcome, one logging panel with an exercise switcher, a floating
rest timer, tap-to-edit sets, adding sets to past days, a second ring lap past your
goal, stacked tappable charts, medal badges with progress, auto-saving settings,
bottom sheets instead of browser pop-ups, iPhone launch screens and a sync status
indicator.

Live at https://daily-100s.pages.dev

## How it works

Static files, no build step. Data lives in the browser's localStorage on the
device. There is no account. Two optional features use a small backend in
`functions/` (Cloudflare Pages Functions + a D1 database, configured in `wrangler.toml`):

- **Sync** (Settings → Sync across devices): stores a copy of your data under a private
  code. Enter the code on another phone to link it. Changes merge; deletes and resets carry over.
  The server keys data by a SHA-256 of the code, so the code itself is never stored.
- **Push reminders** (Settings → Daily reminder): a real notification at your reminder
  time. On iPhone this works only from the Home Screen app (iOS 16.4+). If sync is on,
  days you already finished are skipped. `.github/workflows/reminders.yml` calls
  `/api/push/tick` every 15 minutes to send the reminders that are due.

Because the data is on one device only:

- The app asks the browser to keep its storage (`navigator.storage.persist`).
- It shows a banner if you have never exported a backup, or your last one is 7+ days old.
- **Settings → Data → Export JSON backup** saves everything; **Import JSON backup** restores it
  (on a new phone, or after the browser clears site data).
- On iPhone, add it to the Home Screen. Safari can clear data for sites you
  haven't opened in a while, and installed web apps are treated more safely.

## Deploy

Pushes to `main` deploy automatically to Cloudflare Pages
(https://daily-100s.pages.dev). Edit a file here on GitHub and the live site updates.

When you change any file, bump `CACHE` in `sw.js` (for example `push100-v6` → `push100-v7`)
so installed copies drop the old cache.

## Run locally

Serve the folder with any static server, for example:

```
python3 -m http.server
```

Then open http://localhost:8000. Sync and push need the backend; run
`npx wrangler pages dev .` to get those locally.

## Files

- `index.html` — the app shell
- `styles.css` — styling, dark and light themes
- `app.js` — app logic and data
- `fx.js` — haptics, sounds, confetti, screen wake lock
- `sync.js` — sync and push notification client
- `functions/api/[[path]].js` — backend API (sync, push)
- `wrangler.toml`, `schema.sql` — Cloudflare Pages + D1 config and database schema
- `.github/workflows/reminders.yml` — sends due reminders every 15 minutes
- `manifest.webmanifest` — installable app manifest
- `sw.js` — service worker, caches the app shell for offline use
- `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` — app icons
- `splash/` — iPhone launch screens, one per screen size
