# ADR-0006 — Legal page shell, breadcrumb JSON-LD helper, minimal module interfaces

_Date: 2026-11-27 (governance round 7). Status: accepted, enforced._

## Context

The round-7 scan found:

- `src/pages/legal/privacy.astro` and `src/pages/legal/tos.astro` duplicated
  the entire page skeleton (header, back-link, `.legal-page` prose styles —
  ~60 lines of identical CSS) — a change to one legal page's chrome had to be
  made twice.
- Nine pages each wrote a literal `BreadcrumbList` JSON-LD object by hand
  (same shape, different items).
- 42 exported symbols across `src/lib`, `src/client`, `workers` and
  `scripts/lib.mjs` had zero references outside their defining file — dead
  public surface (e.g. `escapeIcal`, `foldLine`, `OG_W`, `weekRange`,
  `AWIN_AFFILIATE_ID`), making modules shallower than they look.

## Decision

- **`src/layouts/LegalLayout.astro`** is the one shell for `/legal/*`:
  BaseLayout + header + back-link + the prose `<style>` block (union of both
  pages' rules, incl. the list styles). `privacy.astro` (162 → 71 lines) and
  `tos.astro` (121 → 42 lines) now pass `title`/`description`/`canonicalUrl`/
  `heading`/`date` and put only their body copy in the slot.
- **`breadcrumbJsonLd(...trail)` in `src/lib/seo.ts`** builds the
  BreadcrumbList (Home is always first; relative paths are absolutized against
  https://dord.racing, absolute URLs pass through). All 9 pages migrated;
  verified in the built HTML: exactly one BreadcrumbList per page with the
  same positions as before.
- **Minimal interfaces**: removed the `export` keyword from 42 symbols whose
  only references are inside their own module (list produced by a
  repo-wide dead-export scan, each verified to have zero external references
  before touching it). Internal helpers stay internal; the public surface of
  each module is now exactly what other modules import.
- **Enforcement**: `scripts/check-architecture.mjs` gains **A6** — a literal
  `"@type": "BreadcrumbList"` outside `src/lib/seo.ts` fails `npm run check`.
  Negative-tested (planted literal in watch.astro → exit 1).

## Consequences

- Legal-page chrome exists once; both pages verified rendering identically in
  `dist/client/legal/*.html` (all `.legal-*` classes present, correct dates,
  same h2 counts).
- Breadcrumb markup can no longer drift between pages.
- `npm run check` exit 0 (81 files / 220 edges, 0 violations, 0 TS errors);
  `npm run build` exit 0.
