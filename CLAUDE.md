# DORD (dord.racing): project notes for Claude

## Working with Yann
- **One command per code block.** When giving Yann commands to run, put each command in its own fenced block, even when they run back to back. The copy button copies the whole block, and he usually needs one line at a time. Number the steps in the prose between blocks instead of stacking commands in one box.
- He works on two machines: Windows (PowerShell) and a Mac (zsh). Write commands that work in both, and quote git refs that contain braces (`'stash@{0}'`): PowerShell and zsh both treat `{}` specially.
- His local checkouts can sit on old or local-only branches: before telling him to `git pull`, have him check `git status` and which branch he's on.

## Stack
Astro static site. All data lives in `data/`. Pages are pre-rendered at build time. Client-side JS handles filters, countdowns, and search.

## Done means
A change is done when all of this is true. Say what you ran and what it showed; "should work" is not done.

1. `npm run check` passes.
2. Anything a visitor can see: `npm run build && npm run verify`, then look at the screenshots of the pages you changed (skill: `verify`).
3. Any date, time, name, number or result: checked against its source (skill: `fact-check`). `npm run check` proves the files agree with each other. It cannot tell that a fact is wrong.
4. The PR says what changed, how it was tested, and what could go wrong.

Who merges is decided by `REVIEW.md`. What DORD is for, how it should look and what to protect are in `docs/PRODUCT.md`, `docs/DESIGN.md` and `docs/SECURITY.md`.

## Never
- Edit a generated file by hand: `data/series.json`, `public/manifest.webmanifest`, `public/llms.txt`, `docs/track-map-status.md`.
- Type a season year into a template: import `DEFAULT_CALENDAR_YEAR`.
- Write an event `date` in circuit time. It is Paris time with Paris's offset that day (`node scripts/tz.mjs` converts).
- Change a live URL or an existing event `slug`.
- Fill a gap with a guess. Unannounced is `TBC`; an unknown figure is `null`.
- Use a colour, font or size literal in site CSS: use `var(--token)`.
- Put a tracking link in the HTML, or a secret in the repository. The repository is public.

## Rules by area
The details live in `.claude/rules/` and load by themselves when you read a matching file. They do **not** load when you change a file from a script or with `sed`/`jq`, so read the rule first in that case.

| Before you touch | Read |
|---|---|
| `data/calendar.json`, sessions, one-off events | `.claude/rules/events.md` |
| `data/tracks.json`, track SVGs, layouts, FIA grades | `.claude/rules/tracks.md` |
| World map, venue plans, sectors | `.claude/rules/maps.md` |
| Series pages, seasons, standings, rollover | `.claude/rules/seasons.md` |
| Any CSS or component, themes, accessibility | `.claude/rules/design.md` |
| Home calendar, banners, footer loop | `.claude/rules/home.md` |
| SEO, landing pages, share cards, partner links, redirects | `.claude/rules/growth.md` |
| Workers, API routes, deploys, secrets | `.claude/rules/deploy.md` |
| Which file makes which page | `.claude/rules/pages.md` |
| `npm run` commands | `.claude/rules/scripts.md`, `scripts/README.md` |
| Status docs | `.claude/rules/docs.md` |

## Key data files
- `data/tracks.json` — 139 tracks, one object per venue
- `data/calendar.json` — race calendar, nested month → week → events. Every month carries an explicit `"year"`. `npm run check` fails when a month has none, when an event's date doesn't fit its month's year or its week label, or when two events would share an event-page URL
- `data/seriesContent.json` — series metadata (name, description, history, socials, teams). A series with a teams table (`teamsHeaders` / `teamsRows`) also says which season the table is for in `teamsSeason`: bump it when you replace the entry list (`npm run check` requires it)
- `data/venues/{slug}.json` — venue plans from OpenStreetMap (layouts, pit lane, start line, corner names, grandstands, gravel, buildings, parking), in metres from the track's `lat`/`lng`. Written by `npm run venues:fetch`, never by hand (see "Venue maps")
- `data/recaps/{season}/week-{n}.json` — the weekly results articles (`/results/{season}/week-{n}`): headline, intro, and per event the podium, a short story and its sources. Winners come from `calendar.json`. Written each Monday by a scheduled Claude task following `docs/queues/weekly-recap.md`; `npm run check` (`check-recaps.mjs`) validates them
- `data/blog/{slug}.md` — the blog (`/blog/{slug}`): front matter + Markdown. A road trip lists its stops as event pages; dates, venues and the route map come from `calendar.json` and `tracks.json`. How to write one: `docs/queues/road-trips.md`; `npm run check` (`check-blog.mjs`) validates them
- `data/series.json` — race date/time index used for countdowns (**generated** — never edit by hand; run `npm run gen:series` after editing `calendar.json`)

## Sandboxed / remote editing note
When the repo is edited through a sandbox or remote file bridge rather than locally, prefer the **Read tool** over bash `cat` to verify file state — a mounted filesystem may serve a stale cached view after an external tool writes. Avoid running `git` across such a bridge: even read-only commands like `status` and `diff` take `.git/index.lock`, and a bridge that cannot delete files will leave the lock behind.

## When Yann corrects you
Fix it, then make the correction permanent in the same PR, at the strongest level that fits: a check in `scripts/` if a script can catch it, else a line in the matching rule, else a line here. Keep this file under 200 lines: move detail to a rule before adding more.
