# 2026 Motorsport Calendar — Project Notes for Claude

## Working with Yann
- **One command per code block.** When giving Yann commands to run, put each command in its own fenced block, even when they run back to back. The copy button copies the whole block, and he usually needs one line at a time. Number the steps in the prose between blocks instead of stacking commands in one box.
- He works on two machines: Windows (PowerShell) and a Mac (zsh). Write commands that work in both, and quote git refs that contain braces (`'stash@{0}'`): PowerShell and zsh both treat `{}` specially.
- His local checkouts can sit on old or local-only branches: before telling him to `git pull`, have him check `git status` and which branch he's on.

## Stack
Astro static site. All data lives in `data/`. Pages are pre-rendered at build time. Client-side JS handles filters, countdowns, and search.

## Key data files
- `data/tracks.json` — 139 tracks, one object per venue
- `data/calendar.json` — race calendar, nested month → week → events. Every month carries an explicit `"year"`. `npm run check` fails when a month has none, when an event's date doesn't fit its month's year or its week label, or when two events would share an event-page URL
- `data/seriesContent.json` — series metadata (name, description, history, socials, teams). A series with a teams table (`teamsHeaders` / `teamsRows`) also says which season the table is for in `teamsSeason`: bump it when you replace the entry list (`npm run check` requires it)
- `data/venues/{slug}.json` — venue plans from OpenStreetMap (layouts, pit lane, start line, corner names, grandstands, gravel, buildings, parking), in metres from the track's `lat`/`lng`. Written by `npm run venues:fetch`, never by hand (see "Venue maps")
- `data/recaps/{season}/week-{n}.json` — the weekly results articles (`/results/{season}/week-{n}`): headline, intro, and per event the podium, a short story and its sources. Winners come from `calendar.json`. Written each Monday by a scheduled Claude task following `docs/queues/weekly-recap.md`; `npm run check` (`check-recaps.mjs`) validates them
- `data/blog/{slug}.md` — the blog (`/blog/{slug}`): front matter + Markdown. A road trip lists its stops as event pages; dates, venues and the route map come from `calendar.json` and `tracks.json`. How to write one: `docs/queues/road-trips.md`; `npm run check` (`check-blog.mjs`) validates them
- `data/series.json` — race date/time index used for countdowns (**generated** — never edit by hand; run `npm run gen:series` after editing `calendar.json`)

## The season year
The season the site presents as current is `DEFAULT_CALENDAR_YEAR` in `src/lib/season.ts`, and that is the only place it is written.

- **In templates, import the constant.** Never type the season year (or the next one) into a title, heading, description or link: `npm run check` fails on it (`scripts/check-season.mjs`). For the next season use `DEFAULT_CALENDAR_YEAR + 1`.
- **Prose about one season** lives in two files that say which season they cover: `src/lib/faq.ts` (`FAQ_SEASON`; the home FAQ and its JSON-LD are hidden while it is not the current season) and `src/lib/seasonCopy.ts` (series meta descriptions keyed by season; a season with no block gets a sentence built from the calendar).
- **`public/manifest.webmanifest` and `public/llms.txt` are generated** by `npm run gen:season` (`scripts/gen-season-files.mjs`), from the constant and `data/seriesContent.json`. Change their wording in the script, not in the files; `npm run check` fails when a committed copy is stale. Run the command after editing a series name, category or tagline.
- **Week-card ids** (`week-12`, `2027-week-12`) come from `weekAnchor()` in `src/lib/season.ts`: the home page, the search index and the newsletter worker all call it.
- **Rolling over:** change the constant, run `npm run gen:season`, run `npm run check` and read its reminders. The constant governs site-wide wording (home, series guide, track browser, results, embeds) and which season track pages list. Series pages do not depend on it: see the next section.

## Series pages and seasons
The rules live in `src/lib/seriesSeasons.ts`. Read its header before touching either series template.

- **`/series/{slug}/{season}` is permanent.** Every season of a series that has rounds in `calendar.json` gets one, past seasons included (winners and, when the tables are that season's, final standings). Never remove or redirect one.
- **`/series/{slug}` (the hub) follows the series, not the site.** On every build it shows the earliest season that is not over yet, or the latest season we have. A season counts as over `SEASON_GRACE_DAYS` (14) after its last round, so the hub keeps the final results up for two weeks and then moves to the next calendar by itself. A series with no next calendar stays on its last season.
- **Canonical.** The season page of the season the hub is showing names the hub as its canonical URL; every other season page is its own canonical.
- **Linking.** Build links to a season with `seriesSeasonPath(slug, season)`: it returns the hub for the season the hub shows and the season page otherwise. Don't write `/series/${slug}/${year}` by hand outside the two series templates.
- **Seasons are not calendar years.** They come from `seasonOf()`: Formula E and Asian Le Mans rounds from October on belong to the season named for the following year. Use `seasonRounds(slug, season)`, not `eventsForSeries(slug, year)`, for anything shown per season.
- **Standings** (`src/components/SeriesStandings.astro`, used by both templates) belong to one season per series, worked out from the tables' `updatedAt`. On a hub that has moved on they are headed "Final {season} Championship Standings" and sit below the calendar.
- **Call the clock inside a render.** `currentSeason()` reads `Date.now()` when called. Don't cache its result at module top level: the prerenderer's clock only runs while a page renders.

## Track object shape
```json
{
  "slug": "silverstone",
  "name": "Silverstone Circuit",
  "city": "Silverstone",
  "country": "UK",
  "continent": "europe",
  "browserSvg": "silverstone.svg",
  "calendarSvgs": ["silverstone.svg"],
  "bio": "...",
  "type": "permanent",
  "direction": "clockwise",
  "length": 5.891,
  "turns": 18,
  "lapRecord": { "time": "1:27.097", "driver": "Max Verstappen", "series": "F1", "year": 2020 },
  "website": "https://www.silverstone.co.uk",
  "logistics": {
    "nearest_airport": "BHX - Birmingham Airport",
    "transport": "Rail to Milton Keynes Central, then the official Silverstone shuttle bus…",
    "accommodation_hub": "Milton Keynes — the shuttle hub with the most hotel stock…",
    "travel_tip": "Book the Silverstone Bus from Milton Keynes Central with your ticket…",
    "affiliate_hooks": ["Hotels in Milton Keynes", "Hotels near Silverstone", "Birmingham car rental"]
  }
}
```

`type` values: `"permanent"` | `"street"` | `"oval"` | `"mixed"`

### Layouts: specs live on the layout
A track with a `layouts` array carries `length`, `turns`, `lapRecord` and `fia` on **each layout** (optionally `direction` / `type` when they differ from the track's). The track page swaps the whole specs panel when the visitor picks a layout, and an event page uses the layout its calendar SVG draws (`layoutOfSvg()` in `src/lib/trackSpecs.ts`, shared by both pages). Rules `npm run check` enforces:

- every layout states `length`, `turns` and `lapRecord` itself; use `null` when no reliable figure exists (the page hides that cell) rather than leaving the key off, so a layout can never show another layout's numbers;
- exactly one layout draws `browserSvg` (the default: the page opens on it), and the track's own `length` / `turns` / `lapRecord` mirror it, since other pages read those;
- `lapRecord` is `{ time: "m:ss.mmm", driver, series, year }`. Give the record of the layout as it is today (Brands Hatch's 1986 F1 lap is on the old layout), with the record's own series (`Formula E`, `MotoGP`, `WorldSBK`).

### `fia`
`{ "grade": "1", "pole": "Left" }` from the FIA's list of licensed circuits (`agent-tasks/reference documents/circuits_fia20260331_0.pdf`, local only: not in git; updated 2026-03-31). Optional: a track the FIA doesn't list has none, and nothing is made up for it. Rendered by the FIA Grade and Pole Position cells in the specs grid of `/tracks/[slug]`.

- **A grade belongs to a layout.** A single-layout track carries `fia` on the track; a track with `layouts` carries it on each layout the FIA lists (Silverstone GP is Grade 1, the National loop Grade 2), and the page swaps the cell with the layout buttons. `npm run check` rejects `fia` on a track that has layouts.
- `grade` is one of `1 2 3 3E 3R 4 6A 6R 6RW FE`. `pole` is `Left` or `Right` and is **omitted** when the FIA gives none (Arlington, The Bend, Lousada).
- The cross-check of the whole FIA list against `tracks.json` and the SVGs lives in the last section of `docs/track-map-status.md` (see Status docs). Licence expiry dates are deliberately not stored.

### `logistics`
Present on all 139 tracks. Rendered by `src/components/GettingThereCard.astro` in the right column of `/tracks/[slug]`. Rules when editing:

- `nearest_airport` — always `"IATA - Full Name"`. The three-letter code is parsed on display; keep the ` - ` separator.
- `accommodation_hub` — where fans should actually book, which is often **not** the venue city (Haarlem for Zandvoort, Milton Keynes for Silverstone). This field feeds the hotel affiliate link via `accommodationQuery()`, so lead with the place name and put the reasoning after an em dash.
- `travel_tip` — one actionable, non-obvious tip. Not marketing copy.
- `affiliate_hooks` — exactly 3 search keywords. Rendered as non-clickable chips.

## Optional event fields in `calendar.json`
Beyond `series`/`tag`/`title`/`time`/`track`/`date`/`shortName`:

- `date` is the race start in **Paris time with Paris's offset that day** (`+01:00` in winter, `+02:00` in summer), never the circuit's offset, and for a 24-hour race the start, not the finish. Its Paris clock must be one of the times `time` lists (for a multi-race row, the race the countdown should target). `npm run check` (`date-paris-time`) fails otherwise. Convert circuit-local times with `node scripts/tz.mjs`.

- `start` / `end` — ISO dates of the event's own weekend. The week label spans every series in that week, so without these an event page can show the wrong first day. Set for every F1 round (`npm run check` enforces it, and that it is under a week long and matches `date`).
- `slug` — pins the event URL when a title changes after the page went live (`"Bahrain GP"` → `"Bahrain GP in Malaysia (Sepang)"` keeps `/events/2026/f1-bahrain-gp`). Never change an existing one.
- `venue` — `{ name, city, country }` for a confirmed event whose circuit has no track entry or SVG yet (`track: "tbc.svg"`). Without it a `tbc.svg` event gets no page.
- `classes` — `["GTD PRO", "GTD"]`: classes on the grid, shown as chips in the home-row panel. Only add what an official source confirms for that round.
- `sessions` — `[{ day: "SAT", label: "Qualifying", time: "21:35", duration?: "2h40" }]`: the weekend in **Paris time**, in weekday order, one home-row line per day. Optional. `time` is what the row displays (the time chip); `date` is the instant everything else uses: countdowns, live flags, `series.json`, calendar feeds and the newsletter (share images show a time only when the two agree). Change `time` and `date` together, and keep the single `RACE` session equal to `time` (`npm run check` enforces this, and that its weekday matches `date`). A session after midnight Paris belongs to the next `day`.
- `sprint: true` — the weekend has a sprint race: the row shows a SPRINT tag.
- `races` — `[{ label: "R1", time: "SAT: <span class=\"hl\">17:00</span>" }]`: one line per race in the expanded row, for a weekend whose races aren't described by `sessions` (ignored when `sessions` is set).
- `sub[].round` / `sub[].day` / `sub[].time` — extend a support-series row (`"Rd 5"`, `"SUN"`, `"10:00"`) so it gets its own time chip. `time` needs a `day`. A `badge` key with no `.b-{key}` rule in `global.css` renders without a background.

**One-off events** (Race of Champions, Dakar, Isle of Man TT, Pikes Peak, Goodwood Festival of Speed, Macau GP) use `"series": "oneoff"`, tag `ONE-OFF`. It is registered like a series (seriesContent, tokens, labels) but its category is `Special Events`, so it stays off the `/series` grid and out of the championship count in `gen:season`. A one-off with no track entry uses `tbc.svg` + `venue`.

`data/seasons.json` holds per-series, per-season notes (summary, what changed, status) rendered on `/series/{slug}/{year}`. Optional: a season page without notes shows its rounds only.

## SVG naming convention
| Pattern | Use |
|---|---|
| `{venue}.svg` | Generic / single-series |
| `{venue}-motogp.svg` | MotoGP uses a different layout |
| `{venue}-fe.svg` | Formula E street overlay |
| `{venue}-wsbk.svg` | WSBK-specific layout |
| `{venue}-oval.svg` | Superspeedway oval |
| `{venue}-road.svg` | Road course at an oval venue |
| `{venue}-f1.svg` | F1-specific when MotoGP also uses the venue |
| `{location}-wrc.svg` | WRC / ERC national flag |

All SVGs live in `public/assets/tracks/maps/`.

## Adding new SVG track maps
When the user says they added new SVGs, do ALL of the following — do not skip any step:

### 1. Set `browserSvg` in `data/tracks.json`
`browserSvg` is the SVG shown in the track browser grid and on the track detail page hero. It must be set explicitly — it is **not** inferred from `calendarSvgs`.

For each new SVG, find the matching track by slug and add/update `browserSvg`:
```json
"browserSvg": "silverstone.svg"
```

- If a venue has multiple layouts (e.g. `daytona-oval.svg` + `daytona-road.svg`), pick the primary one for `browserSvg` (usually the most-used layout). The others only need to appear in `calendarSvgs` or `layouts[].calendarSvgs`.
- WRC/ERC flag SVGs (`*-wrc.svg`) have no track entry — skip them.
- `tbc.svg` / `tbd.svg` are placeholder infographics — skip them.

### 2. Verify `calendarSvgs` references in `data/tracks.json`
Check that every SVG filename referenced in `calendarSvgs` (or `layouts[].calendarSvgs`) for that track matches the actual file on disk. Filenames are case-sensitive.

### 3. Regenerate `docs/track-map-status.md`
Run `npm run gen:map-status`. The file is generated from the SVGs on disk, `tracks.json` and `calendar.json`: it sorts each file into its section (calendarSvg-only variants included), recounts the **Summary** and sets the date. Don't edit counts or lists by hand: `npm run check` regenerates the file and fails when the committed copy differs.
- To annotate a file (the "— Indy Circuit" style suffix), edit its entry in `docs/track-map-status.md`, then run the command again: annotations and the **Naming Convention** section are carried over.

### 4. Sanity-check SVG renders
The browser grid (`tracks/index.astro`) and track detail page (`tracks/[slug].astro`) both inline SVGs via `import.meta.glob` at build time. If `browserSvg` points to a file that doesn't exist on disk, the card silently falls back to the placeholder — no build error. So always confirm the filename in `tracks.json` exactly matches what's on disk.

## Multi-layout tracks
Some venues use multiple SVG files for different series (e.g. Daytona, Barcelona, Red Bull Ring). These have a `layouts` array:
```json
"layouts": [
  { "id": "oval", "label": "Oval (NASCAR)", "calendarSvgs": ["daytona-oval.svg"] },
  { "id": "road", "label": "Road Course (IMSA)", "calendarSvgs": ["daytona-road.svg"] }
]
```
The hover-dim JS in the browser and detail page reads `<g id="layout-{id}">` groups inside the SVG to highlight the active layout.

## Status docs
**Where notes live:** everything in git is under `docs/` (index: `docs/README.md`); `docs/queues/` holds the agent briefs and run logs. `agent-tasks/` is gitignored local scratch (raw agent output, `research-2027/`, SEO reports, reference PDFs): never make a tracked file depend on it.

- `docs/track-map-status.md` — SVG inventory: what's on disk, what's browser-mapped, what's still missing (including calendar events drawn on `tbc.svg`, read from `calendar.json`). Generated: run `npm run gen:map-status` whenever you add an SVG (step 3 above); `npm run check` fails when it is stale.
  Its last section, "FIA Licensed Circuits — Cross-check", is the exception: it is written by hand from the FIA PDF and `gen:map-status` carries it over untouched. It lists the FIA layouts matched to a drawn SVG (A), FIA layouts of tracks we have with no SVG (B), the FIA venues that are **not** in `tracks.json` (C: 63 venues, deliberately not added yet) and tracks with no FIA row (D). When you add a part-C venue to `tracks.json`, move its row into A or B: `npm run check` fails while a part-C slug exists in `tracks.json`. Redo the section when the FIA publishes a new list.
- `docs/event-track-pages-status.md` — 2027 research merge status. Its "Track data gaps" block is generated: it lists which optional `tracks.json` fields are empty, per field and per track. Run `npm run gen:track-gaps` after editing `tracks.json`; `npm run check` fails when it is stale.
- `docs/2027-calendar-status.md` — which series have 2027 rounds in `calendar.json` and which are still outstanding.
- `docs/code-audit-status.md` — what is still open from the November 2026 code audit: rollout checks, decisions for Yann, the data-job list and small code items. Tick items as they're done; delete the file when nothing is left.
- `docs/watch-broadcasters-status.md` — where-to-watch coverage per series and country, the official source for each, and the known gaps. Rights change every season: update it whenever you touch `howToWatch`.

## Pages
| Route | File | Notes |
|---|---|---|
| `/` | `src/pages/index.astro` | Main calendar |
| `/series` | `src/pages/series/index.astro` | Series grid |
| `/series/[slug]` | `src/pages/series/[slug].astro` | Series hub: teams, standings, how to watch, and the calendar of the season that series is in (chosen per series, see "Series pages and seasons") |
| `/series/[slug]/[year]` | `src/pages/series/[slug]/[year].astro` | One season of a series, permanent: `/series/f1/2027`, `/series/imsa/2026`. One page per season that has rounds |
| `/[season]-[series]-calendar` | `src/pages/[season]-[series]-calendar.astro` | Search landing pages: `/2027-f1-calendar`, `/2027-motogp-calendar`, `/2027-wec-calendar` (see "Landing pages") |
| `/[season]-f1-testing-car-launches` | `src/pages/[season]-f1-testing-car-launches.astro` | Winter tracker: tests, launches, F1 car launches (see "Landing pages") |
| `/events/[year]` | `src/pages/events/[year]/index.astro` | Every event of a season, by month. A search landing page (Bing's most-clicked): keep its URL, title and H1 |
| `/events/[year]/[slug]` | `src/pages/events/[year]/[slug].astro` | Event page |
| `/tracks` | `src/pages/tracks/index.astro` | World map of every track (`WorldMap.astro`, see "World map"), then the track browser (continent + type filter). `/map` redirects here |
| `/tracks/[slug]` | `src/pages/tracks/[slug].astro` | Track detail |
| `/venue-map/[slug].json` | `src/pages/venue-map/[slug].json.ts` | Laps of a venue OSM maps, for the world map |
| `/data/series.json` | `src/pages/data/series.json.ts` | Race dates for countdowns |
| `/data/search.json` | `src/pages/data/search.json.ts` | Search index (tracks, series and events) |
| `/data/calendar.json`, `/data/tracks.json` | `src/pages/data/*.json.ts` | The data files as served; the newsletter worker reads them |
| `/watch` | `src/pages/watch.astro` | This weekend's sessions and broadcasters (visitor's country) |
| `/results` | `src/pages/results.astro` | The latest weekend wraps, then winners by month |
| `/results/[season]/week-[n]` | `src/pages/results/[season]/[week].astro` | Weekly results article ("Weekend wrap"), one per file in `data/recaps/`. Permanent |
| `/blog` | `src/pages/blog/index.astro` | Road trips and the latest weekend wraps, as big picture previews (`PostCard.astro`; the home page shows the latest road trip under the newsletter banner) |
| `/blog/[slug]` | `src/pages/blog/[slug].astro` | One article, from `data/blog/{slug}.md`. Permanent: never rename a file once it is live. Articles and weekend wraps share the `.reading` layout: centred text, `Chapters.astro` in the left margin |
| `/newsletter`, `/newsletter/thank-you` | `src/pages/newsletter.astro`, `src/pages/newsletter/thank-you.astro` | Sign-up |
| `/legal/privacy`, `/legal/tos` | `src/pages/legal/*.astro` | Privacy policy, terms |
| `/embed/[series]` | `src/pages/embed/[series].astro` | Calendar widget other sites frame (own styles, `?theme=light`, `?limit=`) |
| `/ical/[series].ics` | `src/pages/ical/[series].ics.ts` | Calendar feeds, one per series plus `all` |
| `/track-svg/[file].svg` | `src/pages/track-svg/[file].svg.ts` | Cleaned maps the `/tracks` grid loads as `<img>` |
| `/api/*` | `src/pages/api/*.ts` | On-demand: `subscribe`, `confirm`, `unsubscribe`, `country`, `ical` (personal feed) |
| `/ig`, `/x`, `/yd` | `public/_redirects` | Short links that redirect to `/` with UTM tags |

## Design tokens
`src/styles/tokens.css` holds every colour, font family, font size, radius, shadow and series colour. It is imported once, before `global.css`, in `BaseLayout.astro`. Rules:

- Site CSS (`global.css` and `.astro` `<style>` blocks) uses `var(--token)`, never literals. `npm run check` enforces this via `scripts/check-tokens.mjs`. If nothing fits, add a token to `tokens.css`.
- Naming is `--{role}-{tier}`, e.g. `--text-muted`, `--line-subtle`, `--surface-raised`, `--fs-sm`. A `-N` suffix (`--text-soft-4`) is a legacy near-duplicate kept for pixel parity: don't reach for it in new code, use the tier's canonical token.
- Roles are split on purpose (`--text-*`, `--line-*`, `--surface-*`/`--card-bg*`). Pick by what the colour does, not by matching the hex.
- Series tokens keep the `--{slug}` / `--{slug}-c` pattern because templates build them from slugs. Per-series `-tag` (tag background adjusted for AA — flat for some, gradient for f1a/fe/wrc/supercars/gtwce/nls) and `-tint` (active filter chip, derived with `color-mix` from `-c`/brand — never hand-type one) live alongside. They mirror the **Series** collection and `Series/{slug}` paint styles in the Figma file.
- Fonts: `--font-mono` (JetBrains Mono) for UI, labels, times; `--font-body` (Inter) for prose; `--font-title` (Orbitron) **only** for page titles (`h1`, series hero, newsletter hero) and big section headers (calendar months, FAQ, newsletter banner) and article titles on previews (`PostCard.astro`). Files are self-hosted in `public/assets/fonts/` and precached in `public/sw.js` — bump `VERSION` there when fonts change.
- Floors: `--text-meta` is the dimmest readable text (passes AA on `--bg`, `--card-bg`, `--surface-raised`); `--text-dim*`/`--text-faint*` alias it. `--fs-3xs*`/`--fs-2xs*` alias `--fs-xs` (0.7rem).
- Widths: four tiers in `tokens.css`, `--w-prose` (64ch, running text, ~80–85 characters a line), `--w-content` (960px, tables/lists/FAQ), `--w-wide` (1400px, card grids) and `--w-page` (1800px, the container; only the home calendar uses all of it). Don't write a literal `max-width` for a content block. Put `main-section--content` on `<main>` for row-by-row pages (series, season, watch); it left-aligns the capped column with the page title (centre it by changing `margin-inline: 2% auto` to `auto` in `global.css`). Running text gets `--w-prose` via the list at the end of `global.css`: add new paragraph classes there.
- Out of scope: email HTML (`api/subscribe.ts`, `workers/newsletter.ts`, since mail clients lack CSS variables), `api/unsubscribe.ts`, the embed iframe (own local tokens + light theme), `<meta name="theme-color">` (a literal, kept in step by the theme script), the OG share cards (always dark).

### Light / dark theme
Dark is the base and the default; light is an override block, so adding light mode did not touch a single dark value.

- **Where.** `tokens.css` declares the dark theme under `:root, .theme-dark`, and a `:root[data-theme="light"]` block at the end that redeclares only what differs. Fonts, sizes, radii, series colours and series tags are shared. Image scrims (`--scrim`, `--scrim-banner*`, `--scrim-hero`, `--scrim-card`) and `--brand-*` stay dark in both themes on purpose.
- **Who sets it.** An inline script in `BaseLayout.astro` `<head>` sets `<html data-theme>` before first paint: the choice stored under `localStorage['dord-theme']`, else the OS `prefers-color-scheme`. The module script further down (`applyTheme`) keeps it in sync: the switch in `Nav.astro` (`.theme-toggle`, label "Dark mode" + `aria-pressed`), live OS changes, and other tabs. The toggle stores a value only when it differs from the OS, so flipping back returns to "follow the OS". Without JS the site stays dark.
- **New colour token.** Declare it in the base block first (otherwise `.theme-dark` areas inherit the light value), then give it a light value. Check AA in both themes; the light text tiers are tuned so every readable one passes on `--bg`, `--card-bg` and `--surface-raised`.
- **Areas on photography keep white text.** Put `class="theme-dark"` on the container (newsletter banner, newsletter and thank-you heroes, track hero, track-browser card images, series-index image cards). It re-applies the dark tokens inside a light page. Don't use it for ordinary cards.
- **White-stroke `<img>` artwork** (nav and social icons, track maps) can't take `currentColor`, so it uses `filter: var(--icon-filter)` / `var(--map-filter)`: `none` in dark, `invert(1)` in light, reset by `.theme-dark`. Rally rows show a national flag, not a map: the `-wrc.svg` images carry `.is-flag` to opt out of the inversion. Inline SVG that needs to follow the theme should use `currentColor`.
- **Red as text.** Use `--accent-red`, not `--f1`: the series red is 3.7:1 on white.

## Home calendar (Week Card / Event Row)
`src/components/EventRow.astro` + `src/styles/calendar.css` implement the Figma **Event Row** and **Week Card** components. Styles are scoped to `.cal-v2` (the calendar container) so shared `.card` / `.event` / `.tag` rules on other pages are unaffected. The calendar follows `DEFAULT_CALENDAR_YEAR`, not the visitor's clock: `index.astro` writes it as `data-season` on `#calendar-container`, and `main.js` files every earlier month under "View Past Events" and puts any later season behind the preview toggle (rules in `src/client/calendarDates.js`, tested by `npm run test:dates`). The "Not yet available for {season}" note above the filters is built by `seriesMissingSeason()` from the data (series that raced before the season and have no round in it): never edit it by hand. `main.js` depends on these hooks — keep them: `.card`, `.c-head` (text must end with the week's date range, it is parsed), `.event[data-series]` (filters), `.meta-time > .hl` (timezone conversion, including the time chip), `.ev-toggle` / `.ev-panel` (expand), `data-ts` (live state). The page does not auto-scroll to the current week on load (the Next Big Thing banner is meant to be seen first); only a `#week-…` hash scrolls.

## The Next Big Thing banner (home)
`src/components/NextBigThing.astro`, the home page's header banner: while an event is near it replaces the DORD banner (`Banner.astro`, passed in as its `fallback` slot, which shows otherwise) and carries the DORD logo top-left. It shows the biggest event starting in the next 28 days, picked at build time (daily rebuild) from `data/nextBigThing.json`: `{ event: "{year}/{slug}", image, why, title? }`, one entry per big event. Date, venue, start time, map and flag come from the event in `calendar.json`, so nothing here changes when a time is published.

- **Backgrounds** are Yann's Figma frames. The Figma file is the only source (no PNG exports are kept in the repo or on his machine): he exports a frame when one changes, and it is converted to `public/assets/next-big-thing/{image}--large.webp` (1800×450) and `--mobile.webp` (900×450) with sharp (quality 78). The images carry no text or icon: the title, meta line, why-it-matters line, track map and flag are HTML on top. An event with no map (rally, `tbc.svg` venue) shows a large flag instead.
- `npm run check` (`next-big-thing`) fails when a pick names no event page or is missing an image.
- **Preview locally:** with `npm run dev` running, open `/?nbt={image}` (`/?nbt=roc`, `/?nbt=lasvegas`) to see any event's banner whatever the date. Dev server only; the built site ignores it.

## Series card countdown (`/series`)
Each card counts down to the series' next race, or reads OFF SEASON. The rule is `countdownTarget()` in `src/lib/offSeason.ts`: `series.json` already holds next year's rounds, so a finished series would otherwise count down to a March opener. A season that hasn't started yet and belongs to a later calendar year (Paris time) stays OFF SEASON until its opener is under 30 days away; once 1 January passes, or once any round of that season has run, it counts down. Seasons come from `seasonOf()`, so a series that starts before January (Formula E, Asian Le Mans) needs an entry in `CROSS_WINTER_SERIES` in `src/lib/season.ts`. A series with no 2027 rounds in `calendar.json` reads OFF SEASON after its last 2026 round, whatever the date.

## World map
`src/components/WorldMap.astro` draws a world map at build time: Natural Earth countries (`world-atlas` 1:50m, simplified in `src/lib/worldMap.ts`) as inline SVG, a pin per track from `tracks.json` `lat`/`lng`, and a panel whose country picker lists each country's tracks. It shows without JS; the script adds country click → zoom + list, pan/drag, and zoom buttons. Used on `/tracks` (every track, `tall` stage: 16:10 and edge to edge on phones; tracks with no event in `DEFAULT_CALENDAR_YEAR` are grey) and on both series templates (`seasonMapPoints()` in `src/lib/seriesMap.ts`: numbered pins per round; rally rounds have no coordinates, so their country is tinted instead).

- **Detail on zoom.** The page carries simplified outlines (~45 KB gzipped). Past 2.5× zoom the script fetches the full 1:50m outline of each country in view from `/map-detail/{key}.json` (`src/pages/map-detail/[key].json.ts`, one static file per country) and swaps it in.
- **Pins, then tracks on the map.** Pins show the track's name on hover. Once a track's lap would be at least ~110 px long on screen, its drawing is placed on the map itself at real size: the SVG's paths (fetched from `/track-svg/{file}`) are scaled so the longest path equals the lap length (`lengthKm`, from the layout the pin draws) and centred on `lat`/`lng`, north up. Clicking a pin zooms straight in on its track. The drawings are stylised, so the shape and size are right but they don't line up exactly with real roads. A track with a venue plan (see "Venue maps") is drawn from its real OSM lap instead.
- **Preview.** A click on a pin opens its `preview` in the panel (drawing, place, layouts, next events or the season's rounds there, link to the track page) instead of leaving the page; without JS the pin is a plain link.
- **Phones.** Under 600px every map is portrait (70% of the screen height) and opens on the slice of the world holding the most pins (rally countries count). Until it is zoomed, a vertical swipe on it scrolls the page.
- **Never an empty view.** A pinch or wheel step that would leave no track, rally stage or rally country on screen is ignored; up close a drag stops with the track still in view; **+** heads for the nearest track. Route any new gesture through `steer()`, not `apply()`.
- Colours are the `--map-*` tokens: blue gradient ocean, white land, light grey borders, the same in both themes.
- Every track needs `lat`/`lng` (`npm run check` fails otherwise).
- Series pages pass `wheelZoom={false}` so the wheel scrolls the page (Ctrl/⌘ + wheel still zooms).
- The plan for the next phases (track layouts on zoom, interactive venue maps) is in the Claude doc "Interactive track maps plan".

## Venue maps (OpenStreetMap)
`src/components/VenueMap.astro` draws a track's venue plan on `/tracks/{slug}` (below the specs) from `data/venues/{slug}.json`: every layout OSM maps as a `type=circuit` relation (chips switch them; the one nearest the track's own length opens), pit lane, start/finish line, corner names (overlapping names are dropped), grandstands (names behind the Stands button and in a list), gravel traps, buildings near the track and car parks. Static SVG at real scale; the script adds layout switching, zoom (buttons, double-click, Ctrl/⌘ + wheel) and drag. The world map draws the same lap (from `/venue-map/{slug}.json`) instead of the stylised SVG once zoomed in, and a pin click fits the venue.

- **Fetching.** `npm run venues:fetch -- silverstone monza` (or `--f1` for the season's F1 venues, `--all`) reads the main OSM API (`api.openstreetmap.org`) one request at a time. Re-run a slug to refresh it, and after changing a track's `lat`/`lng` (`npm run check` fails when a file's origin differs from the pin). In a cloud session Node needs `NODE_USE_ENV_PROXY=1` to use the proxy.
- **Licence.** The data is © OpenStreetMap contributors, ODbL. Every page that draws it shows the credit with a link to openstreetmap.org/copyright; keep it.
- **What counts as a lap.** `type=circuit` relations and `route=raceway` routes (Le Mans' 24-hour circuit). A venue with neither, or whose relations are none of them the track's lap (Croft, Red Bull Ring, Daytona's oval), gets the loop of `highway=raceway` ways closest to the track's `length` (within 15%; `lapLoop()` in the script), named after the matching layout's label (Miami, Ruapuna); when it is the only circuit the plan is framed on it. Failing that, all its raceways become one "All mapped track" layout (it can include link roads and infields). Water: the sea is built from `natural=coastline` (land on its left), plus lakes, rivers and harbours.
- **World map.** It draws the OSM lap only when the chosen layout is within 15% of the track's length (`worldMapCircuit()`); otherwise (Nordschleife, ovals with infield courses) it keeps the stylised SVG.
- **Gaps.** 133 of 139 tracks have a file. Temporary street circuits are sometimes mapped as `temporary:highway=raceway` (Berlin Tempelhof), which counts. The 6 OSM doesn't map (London, Tokyo, Sanya, San Diego, Gold Coast, São Paulo) have none; San Diego's only trace is a few fragments tagged "Coronado Street Course", too broken to draw. Sectors and the starting grid aren't in OSM: see the next bullet.
- **Sectors, timing line, grid.** Our own data, in `data/trackTiming.json`: per slug, the circuit (by its name in the venue file), the timing line, the S1 and S2 points, the sector lengths the FIA prints under its map (`sectorKm`) and the speed trap (the FIA's "T", not a timing line), in the venue plan's metres. Read off the FIA's F1 circuit maps (event notes; the PDFs are in `agent-tasks/reference documents/fia-circuit-maps/`, local only) after fitting each map to the OSM lap. `src/lib/trackTiming.ts` snaps the timing line onto the lap, orders the lap by the track's `direction`, and places S1 and S2 by `sectorKm` from the timing line (scaled to the OSM lap; a lap more than 8% off the FIA total draws nothing), else by snapping the S1/S2 points. An entry whose S1 doesn't come before S2 draws nothing. It lays out 22 grid slots (8 m stagger) behind the OSM start line when one is within 400 m of the timing line, else behind the timing line, on the FIA `pole` side; no `pole` (COTA, Suzuka), no grid. Done for 21 of the 23 F1 venues; Lusail and Madrid are left out because their OSM laps aren't the F1 lap. `npm run check` checks each entry names a venue file and circuit.
- **Hand placement.** For a track with no usable OSM lap, `mapPlacement: { rotate, flip? }` (set for Gold Coast, São Paulo and Sanya, fitted to OSM's streets around them; London and Tokyo still need one) in `tracks.json` turns the stylised drawing on the world map (degrees clockwise) and mirrors it, so it lies north-up like the real circuit. Its size already comes from the lap length.

## Header loop
`Banner.astro` (every page that uses it; on home only when no Next Big Thing is showing) plays a silent 10 s loop of cars on a city street behind the DORD logo. The render comes from Yann's DRNDT Studio NZ edition project. Files in `public/assets/banner/`: `loop--large` (1800×450) and `loop--small` (900×450, phones), each a `.webm`, an `.mp4` and a `.webp` first frame. The still is the LCP image; the video is fetched only after the page has loaded (`src/client/loopVideo.js`, shared with the footer), with the same Pause button and reduced-motion / data-saver / no-JS rules. In a new render, keep the middle calm (the logo and tagline cover roughly 30–70% of the height) and give the files new names: the service worker serves a cached `.webp` as it is. The city is drawn from OpenStreetMap, and the credit is the one in the footer's bottom bar: don't use the banner on a page without the footer.

## Footer loop
`Footer.astro`: flat `--footer-bg` with a silent, looping 3D render of DORD over Queen Street (5 s) along the bottom, the same in both themes. The render comes from Yann's DRNDT Studio NZ edition project. Files in `public/assets/footer/`: `loop--large` (1920×820) and `loop--small` (810×900, phones), each a `.webm`, an `.mp4` and a `.webp` poster; the frame sizes are also written in the component, and `--footer-bg` matches the sky at the top of the picture. The video is fetched only near the footer and played from a blob, because Cloudflare's static assets ignore range requests and Safari needs them. Without JS, with reduced motion or data saver on, only the poster shows. The Pause button is required (motion over five seconds). The city is drawn from OpenStreetMap: the credit is in the picture and, with its link, in the footer's bottom bar.

## Global search
Search index is built at `/data/search.json` from tracks, series and every event. It is fetched lazily on first open. Trigger: click the 🔍 button in nav, or press `/`. Matching and ordering live in `src/lib/search.ts`: accents are ignored, every word must match, upcoming races come before past ones, and a race links to its event page.

## Landing pages, pre-season tracker, sponsor slots
- **Calendar landing pages** (`/{season}-{series}-calendar`): built for every season from `firstSeason` on that has rounds, for the series listed in `data/landingPages.json`. Permanent and self-canonical; rules in `src/lib/landing.ts`. A race start shows only when official (`raceStart()`: the `time` string's race clock equals `date` in Paris), else TBC. JSON-LD: `EventSeries` with one `SportsEvent` per round, `FAQPage` (answers computed from the calendar), breadcrumb. The season page links to it and back.
- **Pre-season tracker** (`/{season}-f1-testing-car-launches`): `data/preseason.json`, keyed by season. Only announced dates, each with `source`; a team's car launch stays TBC until the team names a date (add `launch`, `what`, `source`). Re-check `checked` when you update it. Also feeds `/ical/preseason.ics` and the share card `og/preseason/{season}.png`. Validated by `npm run check` (`preseason`).
- **Calendar export**: `CalendarSubscribe.astro` (Apple/iCal, Google, Outlook, .ics download; optional series checkboxes). URLs come from `src/lib/feeds.ts` (one series = `/ical/{slug}.ics`, several = `/api/ical?series=`).
- **Sponsor and partner slots**: `data/partners.json` (shape in `src/lib/partners.ts`). Empty = nothing rendered. `FoundingSponsor.astro` sits right below the header (home, landing pages, tracker); `PartnerLinks.astro` adds Where to watch / Tickets buttons in each upcoming home event row. Links are `rel="sponsored"` and marked "Partner". Before filling either, update section 6 of `src/pages/legal/privacy.astro`.

## Where to watch / visitor country
The broadcaster list on `/watch` and in each series' "How to Watch" block follows the **visitor's chosen country**, never the browser language (en-US used to put US broadcasters in front of English-speaking Europeans).

- `data/seriesContent.json` → `howToWatch` per series, keyed by ISO country code plus `global`. Only add a country an official source names (see `docs/watch-broadcasters-status.md`).
- `src/client/country.js` — choice stored in `localStorage['dord-country']` (a code, `'global'`, or `'default'` for "no thanks"). No value or `'default'` shows the **US** list; a country with no entry shows the series' `global` option. It fires `dord:country-change` so pages re-render.
- `src/components/CountryDialog.astro` — the popup (a native `<dialog>`), with the dropdown built from whichever country codes appear in the data. It opens on `/watch` on a first visit; series pages show a "Change country" button instead. Esc / clicking outside is "not now" and saves nothing.
- `src/pages/api/country.ts` — returns the country Cloudflare derives from the IP (`request.cf.country`), `private, no-store`. No GPS, nothing logged or stored.
- The wording of the popup is a promise to visitors and is mirrored in section 3 of `src/pages/legal/privacy.astro`. Change both together.

## Affiliate links
`src/lib/affiliates.ts` holds both networks' switches (Travelpayouts' programmes and link builder are in `src/lib/travelpayouts.ts`, which the browser imports too). All outbound partner links go through them, so the kill switches and the placement-tag convention (`track-{slug}-{brand}`, `event-{slug}-{brand}`) hold everywhere.

- **Travelpayouts** (`buildTpLink()`, `TP_PROGRAMS`): the Plan Your Trip card's tours, car hire, transfer and eSIM rows. **The HTML never holds a `tp.media` link**: `href` is the partner's own address plus `data-tp="{PROGRAM}"`, `data-tp-url` and `data-placement` (the sub_id), and `src/client/partnerLinks.ts` writes the tracking link when a person presses or clicks it. Links written into the page were followed by crawlers and counted as clicks. Marker 803849, project 598959. On by default; `PUBLIC_TRAVELPAYOUTS_ENABLED=false` (GitHub Actions variable) turns it off. Add a brand to `TP_PROGRAMS` only once it is "Available" for the Dord project in the Travelpayouts dashboard; its `p` and `campaign_id` come from a link made there (Tools → Links → Full link). Booking.com, GetYourGuide, Viator and DiscoverCars are locked until Travelpayouts reviews the site's traffic (it asks for three steady months), so the hotel row is a plain Booking.com link.
- **Awin** (`buildAwinLink()`): unused. The 2026 applications were declined and Motorsport Tickets, its only merchant here, stopped trading in July 2026: never link to it. Event pages list official sellers only (`src/lib/tickets.ts`).
- The separate Travelpayouts script in `BaseLayout.astro` loads only after cookie consent; it and the links are both described in section 6 of `src/pages/legal/privacy.astro`. Change them together.

## SEO (Bing Webmaster Tools)
- **Titles ≤ 60 characters.** Pass candidates, most to least descriptive, through `fitTitle()` in `src/lib/seo.ts`. Any new template needs it, embed pages included (`/embed/imsa` was 67 characters before). Bing reports "Title too long" per page.
- **Every `<img>` has an `alt`.** Content images get a description (flags use the full country name); decorative ones get `alt=""`. Never leave the attribute off.
- **IndexNow.** The key file `public/e59bb2976b0e6d32bc6852449ff33473.txt` proves ownership and is public by design. Don't rename or delete it: the same key is in `scripts/indexnow.mjs`. `deploy.yml` runs `npm run indexnow` after each deploy and sends only the pages whose built HTML changed (hashes are cached between runs in `.indexnow-hashes.json`, gitignored; a cold cache sends everything).
- Inbound links ("lacks links from high-quality domains") can't be fixed in code.

## Share images & icons
- **Home page card**: `renderHomeCard()` in `src/lib/og.ts` writes `og/home.jpg` in the same build step: the footer render (`assets/footer/loop--large.webp`) with "{season} MOTORSPORT CALENDAR" from `DEFAULT_CALENDAR_YEAR` and the OpenStreetMap credit, so it rolls over with the season.
- **Share cards** (`og:image` / X cards): `src/integrations/og.ts` writes one 1200×630 PNG per event, series, series season and track to `dist/client/og/…png` in an `astro:build:done` hook (~25–40 s, ~690 images). It runs in Node because the Cloudflare adapter prerenders pages inside workerd, where `sharp` and `fs` don't work — don't move it into a page route. Layout and colours: `src/lib/og.ts` (satori → sharp; series colours are read from the `.t-{slug}` / `.ev-{slug}` rules and `tokens.css`). Pages reference them with `ogPath()` from `src/lib/ogPaths.ts`.
- **Icons**: `npm run gen:icons` rebuilds favicons, apple-touch and PWA icons from `src/assets/dord-mark.png`.

## Redirects
`public/_redirects` holds every redirect: `/events`, legacy URLs, the `/ig` `/x` `/yd` short links, and 301s for trailing-slash URLs (Cloudflare's asset handler would otherwise send a 307). Don't add redirects to `astro.config.mjs`: Astro appends them to the same file, and Cloudflare rejects the deploy if a path appears twice.

## Deployment
Two separate Cloudflare Workers, hence two configs — this is intentional, not a duplicate:

| File | Deploys | Notes |
|---|---|---|
| `wrangler.toml` | the Astro site | via `@astrojs/cloudflare` |
| `workers/wrangler.toml` | `dord-newsletter` | `cd workers && npx wrangler deploy --config wrangler.toml`; cron `0 8 * * MON`. The `--config` is needed once the site has been built in the same checkout: the build writes `.wrangler/deploy/config.json` at the root, and Wrangler won't choose between the two |

A push to `main` is built twice: by GitHub Actions (`deploy.yml`) and by Cloudflare Workers Builds, which also builds every PR. Both must run the checks, or a change that fails them can still go live through the other. Cloudflare's build command is set in its dashboard (the site's Worker → Settings → Build): keep it at `npm run check && npm run build`. The **Version command** on the same page runs for every other branch: keep it at `npx wrangler versions upload`. With `npx wrangler deploy` there, every push to any branch replaces the live site, merged or not (it did until 2026-12-22).

`db/schema.sql` is the Turso subscriber schema. Run once, by hand:
`npx turso db shell dord-subscribers < db/schema.sql`

Secrets are Cloudflare/Worker secrets, never committed: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `CRON_SECRET`, `UNSUB_SECRET`.

### Cloudflare-native alternative (parked — decision 2026-11-28)
The newsletter could run 100% on Cloudflare: D1 instead of Turso, Email Service
(`[[send_email]]` binding) instead of Resend. The migration exists as commit
`abe4321` (undone by `8b8b824`; bring it back with `git revert 8b8b824`).
Pricing rule: the Free plan can send ONLY to verified destination addresses
(max 200 per account, each verified by hand via a Cloudflare email); sending to
arbitrary recipients needs Workers Paid ($5/mo, 3,000 emails/mo included, then
$0.35 per 1,000). **Decision (Yann, 2026-11-28): stay on Turso + Resend until the
list is big enough to justify Paid — revisit around April 2027.**

## Scripts
Everything in `scripts/` is reachable through `npm run`, except the shared helpers module `scripts/lib.mjs` (imported by the others — read it first) and the `scripts/tz.mjs` calculator (`node scripts/tz.mjs "YYYY-MM-DD HH:MM" <IANA zone>`). See `scripts/README.md` for the map.

| Command | Does |
|---|---|
| `npm run check` | Data integrity, `docs/track-map-status.md` up to date, design-token checks, generated season files up to date, no season year typed into a template — run before every commit |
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

## Sandboxed / remote editing note
When the repo is edited through a sandbox or remote file bridge rather than locally, prefer the **Read tool** over bash `cat` to verify file state — a mounted filesystem may serve a stale cached view after an external tool writes. Avoid running `git` across such a bridge: even read-only commands like `status` and `diff` take `.git/index.lock`, and a bridge that cannot delete files will leave the lock behind.

## Accessibility checklist (WCAG 2.2 AA)
Run this before merging any new feature or page:

- [ ] Every new text/background color pairing passes AA (4.5:1 normal text, 3:1 large/UI) **in both themes**. Prefer `--text-muted`/`--text-meta` for secondary meta text. Nothing dimmer than `--text-meta` for text.
- [ ] Every new interactive element is keyboard-operable: Tab-reachable, Enter/Space activates, has a visible focus ring (not just `outline: none`).
- [ ] Every new icon/SVG has `aria-hidden="true"` if decorative, or an accessible name (`aria-label`/`<title>`) if it conveys information.
- [ ] Every color-coded element (series tags, status indicators) also conveys meaning via text — color is never the sole indicator.
- [ ] Every new page has `<main id="main-content">` as the primary landmark, with a skip link already present in `BaseLayout.astro`.
- [ ] Toggle/disclosure buttons carry `aria-expanded` and update it in JS. Filter/toggle buttons carry `aria-pressed`.
- [ ] Any new animation/transition is suppressed under `@media (prefers-reduced-motion: reduce)`.
- [ ] Flag `<img>` alt text uses the full country name, not the ISO code.
- [ ] No new font sizes below `0.7rem` (`--fs-xs`) for meta/label text, and no new body text below `0.85rem` (`--fs-base`).
