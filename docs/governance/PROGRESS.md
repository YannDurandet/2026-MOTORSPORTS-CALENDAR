# Governance progress log

Each round must be a closed loop: scan → analyze callers → migrate → delete old →
review → verify (`npm run check` + build) → enforce → record. One commit per batch.

Baseline before round 0: `npm run check` exit 0 (0 errors, 0 warnings).

## Round 0 — 2026-11-27 — scaffolding

- Created `docs/governance/` (ARCHITECTURE.md, TASKS.md, PROGRESS.md, `adr/`).
- Built the architecture map: module boundaries, SSOT table, dependency rules.
- Findings recorded in TASKS.md (T-01…T-06).

## Round 1 — 2026-11-27 — canonical HTTP layer + enforceable architecture

Closed loop: scan found 4 identical JSON endpoint bodies, 2 near-identical
standalone-page shells, 1 stray empty file, and 1 isomorphic module misplaced
in `src/client/`.

- ADR-0001: `src/lib/http.ts` (`jsonResponse`) is now the only JSON Response
  builder — migrated all 4 `src/pages/data/*.json.ts`, `/api/country`,
  `/api/subscribe`. `src/lib/standalonePage.ts` is the one shell for
  `/api/confirm` + `/api/unsubscribe` (union CSS, full `escapeHtml`; the
  unsubscribe page now also sends `noindex` + `private, no-store` like confirm —
  both carry per-recipient tokens, recorded in the ADR).
- Deleted stray empty `tparse.py`.
- Moved `src/client/watchWeekend.js` → `src/lib/weekend.js`: it is pure/
  isomorphic (used at build time AND in the browser), so it belongs in lib;
  `watch.astro` updated. This removed the only ui→client frontmatter import.
- New `scripts/check-architecture.mjs` wired into `npm run check` (runs in CI
  via deploy.yml): A1 no import cycles (78 files / 206 edges), A2 layer
  direction + browser-safety of client-side imports (transitive node-builtin
  scan), A3 canonical `jsonResponse`. Negative-tested: cycle, hand-rolled JSON
  response, and unresolved import each fail the check.
- Verified: `npm run check` exit 0, 0 errors/warnings (baseline preserved).

Commits: `5158c70` (refactor), `8b84f79` (enforcement).

## Round 2 — 2026-11-27 — series metadata SSOT (ADR-0002)

Closed loop: the hardcoded `seriesMetadata` table in `src/client/main.js`
duplicated `data/seriesContent.json` and had drifted (bgt region, asian-le-mans
region); `check-data.mjs` had to scrape main.js by regex to keep them in sync.

- `index.astro` now embeds a `#series-meta` JSON projection of seriesContent;
  main.js derives the lookup, series order and region/category vocabularies
  from it. Deleted the 26-entry hardcoded table.
- Anti-regression: `check-data.mjs` fails if `const seriesMetadata` reappears
  in main.js (replacing the old key-sync check).
- Filter button label falls back to `slug.toUpperCase()` instead of "undefined".
- Verified: `npm run check` exit 0; `npm run build` exit 0; built index.html
  carries all 26 series in `#series-meta`; bundled main.js has no per-series
  table. Deliberate change recorded in ADR-0002 (region buttons now reflect the
  data: +"United Kingdom", +"International").

## Round 3 — 2026-11-27 — deletion + inline-JSON standard

- Deleted `scripts/archive/` (dead one-off migration, zero references outside
  docs; recoverable from git history). Updated scripts/README.md + CLAUDE.md.
- `src/pages/embed/[series].astro`: replaced `define:vars` (does not escape
  `</script>` in strings) with a `#embed-data` block via `jsonForScript` — the
  repo-wide inline-JSON rule — and HTML-escape the strings the script renders
  (title/tag/location). Verified in the built `embed/f1.html` / `embed/all.html`.
- Reviewed remaining inline scripts (watch.astro, BaseLayout.astro): generic
  boot code only, no extractable duplication.
- Verified: `npm run check` exit 0 (typecheck hints dropped 6 → 4); build exit 0.

## Round 4 — 2026-11-27 — final scan + verification

- Negative-tested the ADR-0002 anti-regression (planted `const seriesMetadata`
  in main.js → check fails; removed → green).
- Reviewed remaining surfaces: component scoped styles are per-component (token
  usage enforced by `check-tokens.mjs`); `series/[slug]` vs `[slug]/[year]` are
  distinct pages (hub vs season), not duplicates; the only TODOs left are real
  pending product decisions (Awin approval in `affiliates.ts`).
- ADR-0003 records the enforced module boundaries.
- Final verification: `npm run check` exit 0 (78 files / 207 import edges,
  0 architecture violations, 0 TS errors, 0 warnings, 4 hints vs 6 at
  baseline); `npm run build` exit 0 (711 OG images, sitemap OK).
- Open items left in TASKS.md: T-04 (badge color table vs CSS — needs a tech
  decision on worker-side CSS reads) and T-06 (data-only fixes tracked in
  docs/code-audit-status.md §3 — product/data decisions, out of code scope).

## Round 5 — 2026-11-27 — canonical escaping / date tables / countries split (ADR-0004)

Closed loop: the scan found `escapeHtml` defined in 4 places, month-name
arrays in 4 places, and `src/lib/results.ts` mixing country, date, badge and
results concerns (plus a `seriesShort` name collision with
`src/lib/seriesShort.ts`).

- New `src/lib/html.ts` (`escapeHtml`) — the only escaper; `standalonePage.ts`
  no longer exports one, `api/confirm.ts` + `api/unsubscribe.ts` import from
  `lib/html`; BaseLayout's inline search script and the embed page's inline
  script import it too (verified: built `dist/_astro/html.*.js` is one shared
  chunk used by both bundles). The `escAttr` variant in `tracks/[slug].astro`
  is deleted (full `escapeHtml` is a safe superset in quoted attributes).
- `src/lib/format.ts` now owns `MONTHS_SHORT`/`MONTHS_LONG`/`DAYS_SHORT` and
  `fmtDate`/`monthLabel`/`shortMonthLabel`; callers migrated in
  `results.astro`, `embed/[series].astro`, `workers/newsletter.ts`.
- New `src/lib/countries.ts` (`normalizeCountry`, `isoToName`, `countryName`,
  `isoCountry`, `flagSrc`) split out of `results.ts`; `results.ts` keeps only
  results-page concerns and its badge table is renamed `seriesBadge`
  (documented as an accepted multi-context label in ARCHITECTURE.md).
- New enforceable rules in `scripts/check-architecture.mjs`: A4 (no local
  escapeHtml/esc/escAttr outside `lib/html.ts`) and A5 (no month arrays outside
  `lib/format.ts`). Both negative-tested (planted definitions → exit 1).
- Verified: `npm run check` exit 0 (80 files / 217 edges, 0 violations,
  0 errors, 0 warnings, same 4 hints as baseline); `npm run build` exit 0
  (711 OG images); built embed bundle imports the shared escape chunk.
- ADR-0004 records the decision. Open: T-04 (badge colors) → round 6.

## Round 6 — 2026-11-27 — series badge colors SSOT (ADR-0005, closes T-04)

Closed loop: badge colors lived in the CSS (design source), a regex scrape in
`src/lib/og.ts`, and a hardcoded hex table in `workers/newsletter.ts` (T-04).

- New `scripts/gen-series-colors.mjs` generates `data/seriesColors.json`
  (26 series, bg/fg/edge, var() resolved against tokens.css) from
  `src/styles/global.css`; `--check` mode wired into `npm run check` (and CI
  via it). Negative-tested: stale JSON → exit 1.
- `src/lib/og.ts` imports the JSON; the CSS-regex series parsing is deleted.
- `workers/newsletter.ts` imports the JSON; `SERIES_BADGE` reduced to
  `SERIES_ABBR` (email-only label context) + fallback.
- Verified: `npm run check` exit 0; `npm run build` exit 0; all 711 OG images
  hashed before/after — only the 64 wec/imsa images changed (their `.t-` rules
  omit `color`, so cards now use the site's real badge text color #000 instead
  of the old #fff fallback; deliberate, recorded in ADR-0005), the other 647
  byte-identical.
- Open: T-06 (data-only product decisions, tracked in docs/code-audit-status.md).

## Round 7 — 2026-11-27 — legal shell, breadcrumb helper, minimal interfaces (ADR-0006)

Closed loop: scan found duplicated legal-page chrome, 9 hand-written
BreadcrumbList blocks, and 42 dead exported symbols.

- New `src/layouts/LegalLayout.astro` — one shell for /legal/* (privacy
  162→71 lines, tos 121→42); verified identical rendering in dist.
- `breadcrumbJsonLd()` in `src/lib/seo.ts`; all 9 pages migrated; built HTML
  shows exactly one BreadcrumbList per page with unchanged positions.
- Dropped `export` from 42 internally-only symbols (dead-export scan, each
  verified zero external refs first) — module interfaces now match real usage.
- New enforceable rule A6 in check-architecture.mjs (no literal
  BreadcrumbList outside lib/seo.ts), negative-tested.
- Verified: `npm run check` exit 0 (81 files / 220 edges, 0 violations,
  0 errors, 0 warnings); `npm run build` exit 0.
- ADR-0006 records the decision. Open: T-06 (data-only, out of code scope).

## Round 8 — 2026-11-27 — one global `.section-label` utility

- The uppercase mono section label was scoped identically in 3 files
  (GettingThereCard, tracks/[slug], and TripPlannerCard under the name
  `.tp-label` — with a "Mirrors .section-label" comment admitting the dup).
- `.section-label` now lives once in `src/styles/global.css`; the 3 scoped
  copies are deleted and TripPlannerCard's markup uses the shared class.
  events/[year]/[slug].astro keeps its own variant on purpose (it resets an
  h2's gradient title treatment — different semantics, not merged).
- Verified: `npm run check` exit 0 (check-tokens still green), build exit 0,
  built CSS carries the single global rule, track page still renders 10
  `section-label` usages.
