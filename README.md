# Daily 100s

Offline-first PWA tracker for the daily challenge: 100 push-ups, 100 squats and
100 crunches a day. Rings, set logging, variations, streaks, history and charts,
rest timer, badges, a 30-day challenge, max-rep tests, measurements, recovery
notes, and CSV export plus JSON backup and restore.

Live at https://daily-100s.pages.dev

## How it works

Static files only, no build step and no server. All data lives in the browser's
localStorage on the device. There is no account and nothing syncs anywhere.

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

When you change any file, bump `CACHE` in `sw.js` (for example `push100-v3` → `push100-v4`)
so installed copies drop the old cache.

## Run locally

Serve the folder with any static server, for example:

```
python3 -m http.server
```

Then open http://localhost:8000

## Files

- `index.html` — the app shell
- `styles.css` — styling
- `app.js` — all logic and data
- `manifest.webmanifest` — installable app manifest
- `sw.js` — service worker, caches the app shell for offline use
- `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` — app icons
