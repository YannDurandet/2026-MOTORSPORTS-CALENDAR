# ADR-0005 — Series badge colors: CSS is the single source (T-04)

_Date: 2026-11-27 (governance round 6). Status: accepted, enforced._

## Context

Series badge colors existed in three places that had drifted:

- `src/styles/global.css` — the design source: `.t-{slug}` rules
  (background + optional color, tokens from `tokens.css`) and `.ev-{slug}`
  rules (`--edge`).
- `src/lib/og.ts` — scraped the CSS at build time with regexes to render OG
  share cards.
- `workers/newsletter.ts` — a hardcoded `SERIES_BADGE` table of hex values for
  the email badge (task T-04).

## Decision

Direction: **CSS stays authoritative; code consumes generated JSON.**

- New `scripts/gen-series-colors.mjs` parses `tokens.css` + `global.css`,
  resolves `var()` exactly like the old og.ts parser, and writes
  **`data/seriesColors.json`**: `{ slug: { bg, fg, edge } }` (26 series).
  A `.t-{slug}` rule without `color` inherits the base `.tag` color
  (`--on-series-dark`) — what the site actually renders.
- `npm run check` runs the generator with `--check` (and CI runs `npm run
  check`), so editing a color in CSS without regenerating fails the build.
  Negative-tested: a one-hex edit to the JSON fails `--check` with exit 1.
- `src/lib/og.ts` now imports `data/seriesColors.json` — the CSS-regex code
  for series rules is deleted (the page palette tokens stay read from
  tokens.css, that is a different concern).
- `workers/newsletter.ts` imports the same JSON; its `SERIES_BADGE` table is
  reduced to `SERIES_ABBR` (abbreviations are an email-only display context,
  kept per ARCHITECTURE.md's accepted multi-context labels) plus a fallback.

## Consequences

- One place to edit a badge color: the CSS. Site, OG cards and emails can no
  longer drift.
- Deliberate visual change: OG cards for **wec** and **imsa** (the only two
  `.t-` rules without an explicit `color`) now use the site's badge text color
  `#000` instead of the old `#fff` fallback — white on `#00B9FF`/`#FFD700`
  failed contrast; the card now matches the page, which is what og.ts's own
  doc promised. Verified by hashing all 711 built OG images before/after:
  exactly the 64 images of wec/imsa events, series and tracks changed; the
  other 647 are byte-identical. The email badge text colors for those series
  likewise become the CSS value.
- `npm run check` exit 0 (0 errors/warnings), `npm run build` exit 0.
