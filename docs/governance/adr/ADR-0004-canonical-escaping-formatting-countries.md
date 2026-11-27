# ADR-0004 — Canonical HTML escaping, date formatting, and country helpers

_Date: 2026-11-27 (governance round 5). Status: accepted, enforced._

## Context

The round-5 scan found the same small helpers re-implemented in several
places:

- `escapeHtml` was defined four times: `src/lib/standalonePage.ts`, an inline
  `<script>` in `src/layouts/BaseLayout.astro`, an inline `esc` in
  `src/pages/embed/[series].astro`, and an `escAttr` variant (same minus `>`)
  in `src/pages/tracks/[slug].astro`.
- The `['Jan','Feb',…]` month array existed in `src/lib/results.ts` (twice),
  `src/pages/embed/[series].astro`, and `workers/newsletter.ts`; a
  `['Sun',…]` day array in the embed page.
- `src/lib/results.ts` was a grab-bag: country↔ISO conversion, flag URLs,
  date labels, a series badge table, and the actual results builders.
- Two different exports were both named `seriesShort`: the function in
  `src/lib/seriesShort.ts` (titles/headings) and a `Record` in
  `src/lib/results.ts` (results-page badges) with deliberately different,
  shorter values.

## Decision

- **`src/lib/html.ts`** is the only HTML escaper (`escapeHtml`, escaping
  `& < > "` — safe for text and double-quoted attributes, so the old
  `escAttr` variant is deleted, not kept). Pure/isomorphic, so inline browser
  scripts import it too (Astro bundles the import; verified in the built
  `dist/_astro/html.*.js` chunk shared by the embed and layout bundles).
  `standalonePage.ts` no longer exports it; `api/confirm.ts` and
  `api/unsubscribe.ts` import from `lib/html` directly.
- **`src/lib/format.ts`** is the only home of the English month/weekday name
  tables (`MONTHS_SHORT`, `MONTHS_LONG`, `DAYS_SHORT`) and the
  `fmtDate` / `monthLabel` / `shortMonthLabel` formatters (moved out of
  `results.ts`). Consumers: `results.astro`, the embed inline script, and
  `workers/newsletter.ts`.
- **`src/lib/countries.ts`** (new) owns `normalizeCountry`, `isoToName`,
  `countryName`, `isoCountry`, `flagSrc`, moved out of `results.ts`.
  `results.ts` keeps only results-page concerns: `ResultEntry`,
  `getFlatResults`, `isoWeek`, `venueCountry`, and the badge table, renamed
  **`seriesBadge`** to end the `seriesShort` name collision. The two
  `seriesShort`/`seriesBadge` tables have different length budgets and stay
  separate (recorded in ARCHITECTURE.md's accepted multi-context labels).
- **Enforcement** (`scripts/check-architecture.mjs`, wired into
  `npm run check` and CI):
  - **A4** — no `escapeHtml`/`esc`/`escAttr` definition outside `src/lib/html.ts`.
  - **A5** — no hand-rolled `['Jan','Feb',…]` array outside `src/lib/format.ts`.
  Both negative-tested (planting a definition fails the check with exit 1).

## Consequences

- One escaping implementation means one place to fix if escaping rules ever
  change; the browser bundle deduplicates it into a single shared chunk.
- Date labels can no longer drift between the site, the embed and the email.
- `results.ts` shrank from 173 to ~90 lines and now has one responsibility.
- Behavior preserved: `escapeHtml` additionally coerces `null/undefined` to
  `''` (the old BaseLayout inline version already did; the standalonePage one
  only ever received strings) and escapes `>` in the old `escAttr` call site,
  which is a no-op semantically inside a quoted attribute.
- Verified: `npm run check` exit 0 (0 errors/warnings, same 4 hints as
  baseline), `npm run build` exit 0 (711 OG images), built embed/layout
  bundles import the shared escape chunk.
