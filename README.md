# Daily 100s

Offline-first PWA tracker for the daily challenge: 100 push-ups, 100 squats and
100 crunches a day. Rings, set logging, variations, streaks, history and charts,
rest timer, badges, a 30-day challenge, max-rep tests, measurements, recovery
notes, and CSV/JSON export.

Live at https://100-pushups.pages.dev

## How it works

Static files only, no build step and no server. All data lives in the browser's
localStorage on the device. There is no account and nothing syncs anywhere.

## Deploy

Pushes to `main` deploy automatically to Cloudflare Pages (project
`100-pushups`). Edit a file here on GitHub and the live site updates.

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
