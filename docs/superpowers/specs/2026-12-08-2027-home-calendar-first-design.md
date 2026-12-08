# Show the 2027 calendar first on the home page (design)

_Approved by Yann, 2026-12-08. Size: small change._

## Intent and why
All 2026 events are done and 2027 calendar queries are growing. The site should
present 2027 as the current season now instead of waiting for 1 January.

## Goals
- The home calendar shows 2027 directly: no "Preview 2027 season" button.
- Every 2026 month sits under "View Past Events" (including the empty December).
- A note above the calendar lists the series with no 2027 calendar yet.

## Non-goals / anti-goals
- No change to `/series` card countdowns (`offSeason.ts` already reads OFF SEASON
  until a series opens within 30 days or 1 January passes).
- The note is never hand-edited, and never lists a series that has 2027 rounds.
- No season year typed into a template (`npm run check:season` fails on it).

## Context found
- `DEFAULT_CALENDAR_YEAR = 2027` already shipped in commit `e4e032a`, whose
  deploy failed. Titles, hubs, track pages and season links follow it once the
  fixes for that failure are deployed.
- The home calendar does not follow the constant: `src/client/calendarDates.js`
  `isPreviewYear()` compares against the visitor's clock, so until 1 January
  2027 the 2027 months stay collapsed, and December 2026 stays visible.
- Series with 2026 rounds and no 2027 rounds today: supercars, erc, eurx, f1a,
  psc, tcr (matches `docs/2027-calendar-status.md`).

## Approaches considered
1. **Pass the season constant to the client** (chosen): index.astro writes the
   season onto the calendar container; `main.js` compares month years to it
   instead of the clock. One source of truth, no duplicated year in JS.
2. Move the preview toggle to build time: loses the live clock for the day the
   real year changes, and needs a rebuild to flip.
3. Change `isPreviewYear` to hard-code 2027: breaks the "never type the season
   year" rule.

## Design
- `index.astro`: put `data-season={season}` on `#calendar-container`.
- `main.js`: read it; `isPreviewYear(year)` becomes `year > season`; a month with
  `year < season` is treated as past regardless of today's date (moved into the
  past-events accordion). Preview toggle only appears for a season after the
  constant (none today).
- `index.astro`: compute `pendingSeries` = series with events in the season
  before the constant and none in the constant's season, via the existing
  `seriesSeasons(slug)`; render a short note above the filters when non-empty,
  named with `seriesShort`/series names, styled with design tokens
  (WCAG AA both themes).
- Calendar-week ids already follow the constant (`weekAnchor`): old `#week-12`
  links now point at 2027's week 12, 2026's are `#2026-week-12`. Accepted.

## Left to the builder
Wording and styling of the note (tokens only), exact placement above the filter
bar, and the reminders `npm run check` prints (FAQ and series copy for 2027 are
separate work).
