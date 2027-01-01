---
paths:
  - "data/calendar.json"
  - "data/seasons.json"
  - "data/supportSeries.json"
  - "src/lib/events.ts"
  - "src/lib/sessions.ts"
  - "src/components/EventRow.astro"
---

## Optional event fields in `calendar.json`
Beyond `series`/`tag`/`title`/`time`/`track`/`date`/`shortName`:

- `date` is the race start in **Paris time with Paris's offset that day** (`+01:00` in winter, `+02:00` in summer), never the circuit's offset, and for a 24-hour race the start, not the finish. Its Paris clock must be one of the times `time` lists (for a multi-race row, the race the countdown should target). `npm run check` (`date-paris-time`) fails otherwise. Convert circuit-local times with `node scripts/tz.mjs`.

- `start` / `end` — ISO dates of the event's own weekend. The week label spans every series in that week, so without these an event page can show the wrong first day. Set for every F1 round (`npm run check` enforces it, and that it is under a week long and matches `date`).
- `slug` — pins the event URL when a title changes after the page went live (`"Bahrain GP"` → `"Bahrain GP in Malaysia (Sepang)"` keeps `/events/2026/f1-bahrain-gp`). Never change an existing one.
- `venue` — `{ name, city, country }` for a confirmed event whose circuit has no track entry or SVG yet (`track: "tbc.svg"`). Without it a `tbc.svg` event gets no page.
- `classes` — `["GTD PRO", "GTD"]`: classes on the grid, shown as chips in the home-row panel. Only add what an official source confirms for that round.
- `sessions` — `[{ day: "SAT", label: "Qualifying", time: "21:35", duration?: "2h40" }]`: the weekend in **Paris time**, in weekday order, one home-row line per day. Optional. `time` is what the row displays (the time chip); `date` is the instant everything else uses: countdowns, live flags, `series.json`, calendar feeds and the newsletter (share images show a time only when the two agree). Change `time` and `date` together, and keep the single `RACE` session equal to `time` (`npm run check` enforces this, and that its weekday matches `date`). A session after midnight Paris belongs to the next `day`.
- `lineup` — `[{ team, drivers: [{ name, country }] }]`: who is racing, shown as "Driver line-up" on the event page. For events with no series entry list (Race of Champions); a championship's drivers belong in `seriesContent.json`.
- `sprint: true` — the weekend has a sprint race: the row shows a SPRINT tag.
- `races` — `[{ label: "R1", time: "SAT: <span class=\"hl\">17:00</span>" }]`: one line per race in the expanded row, for a weekend whose races aren't described by `sessions` (ignored when `sessions` is set).
- `sub[].round` / `sub[].day` / `sub[].time` — extend a support-series row (`"Rd 5"`, `"SUN"`, `"10:00"`) so it gets its own time chip. `time` needs a `day`. A `badge` key with no `.b-{key}` rule in `global.css` renders without a background.

**One-off events** (Race of Champions, Dakar, Isle of Man TT, Pikes Peak, Goodwood Festival of Speed, Macau GP) use `"series": "oneoff"`, tag `ONE-OFF`. It is registered like a series (seriesContent, tokens, labels) but its category is `Special Events`, so it stays off the `/series` grid and out of the championship count in `gen:season`. A one-off with no track entry uses `tbc.svg` + `venue`; once it has a map of its temporary track, name that SVG in `track` instead (`hnry-stadium.svg`), still with `venue` and no `tracks.json` entry.

`data/seasons.json` holds per-series, per-season notes (summary, what changed, status) rendered on `/series/{slug}/{year}`. Optional: a season page without notes shows its rounds only.
