---
paths:
  - "scripts/**"
  - "package.json"
---

## Scripts
Everything in `scripts/` is reachable through `npm run`, except the shared helpers module `scripts/lib.mjs` (imported by the others — read it first) and the `scripts/tz.mjs` calculator (`node scripts/tz.mjs "YYYY-MM-DD HH:MM" <IANA zone>`). See `scripts/README.md` for the map.

| Command | Does |
|---|---|
| `npm run check` | Data integrity, `docs/track-map-status.md` up to date, design-token checks, generated season files up to date, no season year typed into a template — run before every commit |
| `npm run verify` | Open the built site in a browser: phone and desktop, dark and light, search, theme switch and event panels (`-- /watch` for given pages, `-- --all` for every page, `-- --live` for dord.racing). Needs a build and Playwright |
| `npm run check:size` | The home page HTML is under 60 KB gzipped. Runs by itself after every `npm run build` |
| `npm run check:tokens` | Just the token check: no colour/font/size/radius literals in site CSS |
| `npm run check:support` | Just the support-series catalog + session status/source check |
| `npm run gen:map-status` | Regenerate `docs/track-map-status.md` from the SVGs on disk, `tracks.json` and `calendar.json` |
| `npm run gen:track-gaps` | Regenerate the "Track data gaps" block in `docs/event-track-pages-status.md` from `tracks.json` |
| `npm run gen:series` | Regenerate `data/series.json` from `calendar.json` |
| `npm run venues:fetch -- <slug…>` | Download venue plans from OpenStreetMap into `data/venues/` (`--f1`, `--all`) |
| `npm run gen:season` | Regenerate `public/manifest.webmanifest` and `public/llms.txt` from the season constant and the series data |
| `npm run check:season` | Just the season check: no season year typed into `src/` or `workers/` |
| `npm run gen:icons` | Rebuild favicons + PWA icons from `src/assets/dord-mark.png` |
| `npm run gen:series-images` | Build the 640px-wide `*-640w.webp` variants of the `/series` grid images |
| `npm run gen:track-pngs` | Export track SVGs to PNGs |
| `npm run recap:brief` | Skeleton of the next weekly results article (`-- 2026 49` for a given week) |
| `npm run social` | The week's Instagram and X posts (images, two short videos with a voice-over and never music, captions) into `social/{monday}/`, not in git (`-- 2027-01-25` for another week, `-- --article` for the newest blog article). How-to: `docs/social-posts.md` |
| `npm run check:recaps` | Just the weekly-article check |
| `npm run trip:ideas` | Races close enough in place and time to make a road trip (`-- 2027 9 450`: season, max days, max km) |
| `npm run check:blog` | Just the blog check |
| `npm run results:gaps` | List past events still missing results (`results-sync.mjs gaps`) |
| `npm run results:brief` | Emit a JSON skeleton for every raced event with no result |
| `npm run results:apply <file>` | Validate + merge a filled skeleton into `calendar.json` |
| `npm run standings:stale` | Which series have raced since standings were last updated |
| `npm run standings:apply <file>` | Validate + merge a standings patch |
| `npm run times:prompt` | Generate a research prompt for TBC session times |
| `npm run times:apply` | Apply researched times back into `calendar.json` |
| `npm run sessions:apply <file>` | Merge researched session/support times into `calendar.json` (dry run unless `--write`) |
| `npm run indexnow` | Submit new/changed pages to IndexNow (Bing and others). Needs a build; CI runs it after each deploy |
| `npm run test:unsub` | Generate/verify unsubscribe tokens locally |
| `npm run typecheck` | TypeScript check (`astro check`); runs at the end of `npm run check`. Cloudflare runtime types come from the committed `worker-configuration.d.ts` (regenerate with `npx wrangler types`) |

Race results live **inline in `data/calendar.json`** (`event.results`). There is no separate results file.

Completed one-off migrations are not kept under `scripts/` anymore (the old
`scripts/archive/` was deleted in governance round 3; recover from git history).
