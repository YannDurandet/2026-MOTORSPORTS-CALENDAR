---
paths:
  - "src/lib/season*.ts"
  - "src/lib/seriesSeasons.ts"
  - "src/lib/offSeason.ts"
  - "src/lib/faq.ts"
  - "src/pages/series/**"
  - "src/components/SeriesStandings.astro"
  - "data/seriesContent.json"
  - "data/standings.json"
  - "scripts/gen-season-files.mjs"
---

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

## Series card countdown (`/series`)
Each card counts down to the series' next race, or reads OFF SEASON. The rule is `countdownTarget()` in `src/lib/offSeason.ts`: `series.json` already holds next year's rounds, so a finished series would otherwise count down to a March opener. A season that hasn't started yet and belongs to a later calendar year (Paris time) stays OFF SEASON until its opener is under 30 days away; once 1 January passes, or once any round of that season has run, it counts down. Seasons come from `seasonOf()`, so a series that starts before January (Formula E, Asian Le Mans) needs an entry in `CROSS_WINTER_SERIES` in `src/lib/season.ts`. A series with no 2027 rounds in `calendar.json` reads OFF SEASON after its last 2026 round, whatever the date.
