# 2027 Home Calendar First — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The home calendar shows the season in `DEFAULT_CALENDAR_YEAR` (2027) directly, files every earlier month under "View Past Events", and lists the series with no 2027 calendar yet in a note above the filters.

**Architecture:** `index.astro` writes the season constant onto `#calendar-container` (`data-season`); `main.js` passes it into the pure date helpers in `src/client/calendarDates.js`, which stop reading the clock to decide what is "preview" or "past by season". The "not yet available" list is computed at build time from `seriesSeasons()`.

**Tech Stack:** Astro (static), vanilla client JS, `node:test` for the pure helpers, design tokens in `src/styles/tokens.css`.

**Spec:** `docs/superpowers/specs/2026-12-08-2027-home-calendar-first-design.md`

## Global Constraints

- Never type the season year in a template or in client code: use `DEFAULT_CALENDAR_YEAR` (`src/lib/season.ts`); `npm run check:season` fails otherwise.
- Site CSS uses `var(--token)` only, no colour/size literals (`npm run check:tokens`); new text passes WCAG AA in dark and light themes; no font size below `--fs-xs`.
- Keep `main.js` hooks: `.card`, `.c-head`, `.event[data-series]`, `#calendar-container`, `.preview-next-*` class names and `#preview-next-content` id.
- No change to `/series` countdowns (`src/lib/offSeason.ts`).
- Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Run `npm run check` before every commit. Only commit when Yann asks.

## Review Focus

- Today still in 2026, constant 2027: no preview button, all 2026 months (including the empty December) in the past accordion.
- Clock in 2028 while the constant is still 2027: 2027 months still go to the past accordion (clock rule still applies).
- A month tagged later than the constant (e.g. 2028) exists: it gets the preview toggle, not silently hidden or shown.
- `data-season` missing or not a number: falls back to the clock year, no exception.
- No series missing a 2027 calendar: no note is rendered (no empty box); a series that has 2027 rounds is never listed.

## File Structure

- Modify `src/client/calendarDates.js` — pure helpers gain a `season` input.
- Create `scripts/test-calendar-dates.mjs` — `node:test` cases; add `test:dates` to `package.json` and to the end of the `check` chain (before `typecheck`); list it in `scripts/README.md`.
- Modify `src/client/main.js` — read `data-season`, pass it to the helpers.
- Modify `src/lib/seriesSeasons.ts` — `seriesMissingSeason(season)`.
- Modify `src/pages/index.astro` — `data-season` attribute, the note markup.
- Modify `src/styles/global.css` — `.season-pending` styles, next to `.season-links`.
- Modify `CLAUDE.md` ("Home calendar" section), `docs/2027-calendar-status.md` date line.

---

### Task 1: Season-aware date helpers

**Files:**
- Modify: `src/client/calendarDates.js` (`isPastMonth`, `isPreviewYear`)
- Create: `scripts/test-calendar-dates.mjs`
- Modify: `package.json` (scripts `test:dates`, and `check`), `scripts/README.md`

**Interfaces:**
- Produces: `isPreviewYear(year: number, season: number): boolean` — `year > season`. `isPastMonth(year: number, month: number, now: Date, season?: number): boolean` — past when `season !== undefined && year < season`, or by the existing clock rule. `isPastWeek` and `weekEnd` unchanged.

- [ ] **Step 1: Write the failing tests** in `scripts/test-calendar-dates.mjs` (`import test from 'node:test'`, `assert from 'node:assert/strict'`, import from `../src/client/calendarDates.js`). Cases, with `now = new Date(2026, 11, 8)` (8 Dec 2026):
  - `isPastMonth(2026, 11, now, 2027) === true` (empty December 2026 is past once the season is 2027)
  - `isPastMonth(2026, 11, now) === false` (no season given: clock rule only, as before)
  - `isPastMonth(2027, 0, now, 2027) === false`
  - `isPastMonth(2027, 5, new Date(2028, 0, 3), 2027) === true` (clock in 2028, constant still 2027)
  - `isPreviewYear(2027, 2027) === false`, `isPreviewYear(2028, 2027) === true`, `isPreviewYear(2026, 2027) === false`
- [ ] **Step 2: Add `"test:dates": "node scripts/test-calendar-dates.mjs"` to `package.json`; run `npm run test:dates`.** Expected: FAIL (`isPreviewYear(2027, 2027)` still compares against a `Date`).
- [ ] **Step 3: Implement** the two signatures above in `calendarDates.js`; update the doc comment on `isPreviewYear` ("later than the season the site presents as current").
- [ ] **Step 4: Run `npm run test:dates`.** Expected: all pass.
- [ ] **Step 5: Append `&& node scripts/test-calendar-dates.mjs` to the `check` script before `&& npm run typecheck`; add a row to `scripts/README.md` for `test-calendar-dates.mjs` (`npm run test:dates`). Do not run `check` yet (`main.js` still uses the old signature until Task 2).**

### Task 2: Home calendar follows the season constant

**Files:**
- Modify: `src/pages/index.astro:230` (`<div id="calendar-container" class="cal-v2">`)
- Modify: `src/client/main.js:8-17`, `:430-440`, `:605-650`

**Interfaces:**
- Consumes: Task 1 helpers.
- Produces: `#calendar-container[data-season]` holding `DEFAULT_CALENDAR_YEAR`; in `main.js` a function `seasonYear(): number` returning `Number(container.dataset.season)` when finite, else `new Date().getFullYear()`.

- [ ] **Step 1: Add `data-season={season}`** to `#calendar-container` in `index.astro`.
- [ ] **Step 2: In `main.js` add `seasonYear()`** and change the three call sites: `inPreview(el)` → `isPreviewYear(yearOf(el), seasonYear())`; `dimPastEvents` → `isPreviewYear(year, seasonYear())` and `isPastMonth(year, monthIdx, now, seasonYear())`; `setupPreviewToggle` filter → `isPreviewYear(Number(el.dataset.year), seasonYear())`.
- [ ] **Step 3: Verify in the preview** (`preview_start` the dev server from `.claude/launch.json`, create the entry first if it does not exist). With the system clock still in December 2026, `read_page` on `/`: no `.preview-next-btn`; `#past-events-summary` text starts with "View Past Events (12 Months)"; first month header in `#calendar-container` is JANUARY (2027). Console has no errors.
- [ ] **Step 4: Run `npm run check`.** Expected: passes.
- [ ] **Step 5: Commit** (when Yann asks): `feat(home): present the season constant's calendar first, file earlier months as past`.

### Task 3: "Not yet available" note

**Files:**
- Modify: `src/lib/seriesSeasons.ts` (add after `seriesSeasons`)
- Modify: `src/pages/index.astro` (frontmatter and markup above `#filter-bar`)
- Modify: `src/styles/global.css` (after `.season-link` rules, ~line 2925)

**Interfaces:**
- Produces: `seriesMissingSeason(season: number): string[]` — slugs whose `seriesSeasons(slug)` has some season `< season` and not `season`, in the display order the home page already uses for series chips (`SEASON_ORDER` first, then alphabetical by slug).

- [ ] **Step 1: Implement `seriesMissingSeason`** in `seriesSeasons.ts` over `allSeriesSeasons()`/`seriesSeasons()`; export it.
- [ ] **Step 2: In `index.astro` frontmatter** compute `pendingSeries = seriesMissingSeason(season).map(slug => seriesShort(slug, (seriesContent as any[]).find(s => s.slug === slug)?.name))`. Render, only when non-empty, directly above `<div id="filter-bar">`: `<p class="season-pending" role="note"><span class="season-pending-label">Not yet available for {season}:</span> {pendingSeries.join(', ')}</p>`. No hardcoded year.
- [ ] **Step 3: Add `.season-pending` / `.season-pending-label`** to `global.css` using only tokens (`--font-mono`, `--fs-xs`, `--text-meta` for the label, `--text-muted` for the names; centred, same left/right rhythm as `.season-links`).
- [ ] **Step 4: Verify in the preview:** the note reads "Not yet available for 2027: …" and lists exactly the six series from `docs/2027-calendar-status.md` (Supercars, ERC, Euro RX, F1 Academy, Porsche Supercup, TCR World Tour); legible in dark and light theme (toggle with `.theme-toggle`); on a 375px viewport (`resize_window` mobile) it wraps with no horizontal scroll.
- [ ] **Step 5: Verify the empty case** by reading the template: the note must be wrapped in `pendingSeries.length > 0 &&`, so no empty box renders. Run `npm run check`. Expected: passes. Commit (when asked): `feat(home): note which series have no calendar for the season yet`.

### Task 4: Docs and final check

**Files:**
- Modify: `CLAUDE.md` (section "Home calendar (Week Card / Event Row)"), `docs/2027-calendar-status.md` (date line)

- [ ] **Step 1: In `CLAUDE.md` add two lines** to the Home calendar section: the calendar follows `DEFAULT_CALENDAR_YEAR` through `data-season` on `#calendar-container` (months before it are "past", months after it sit behind the preview toggle); the "Not yet available" note is computed by `seriesMissingSeason()` and needs no editing.
- [ ] **Step 2: Update the date line** of `docs/2027-calendar-status.md` to 2026-12-08 and note that the home note derives from this data.
- [ ] **Step 3: Run `npm run check` and `npm run build`.** Expected: both succeed; in `dist/` the home HTML contains `data-season="2027"` and the note text.
- [ ] **Step 4: Report** to Yann: what changed, that old `#week-12` links now point at 2027's week 12, and that the FAQ and `seasonCopy.ts` 2027 text are still the `check:season` reminders.
