---
paths:
  - "docs/**"
---

## Status docs
**Where notes live:** everything in git is under `docs/` (index: `docs/README.md`); `docs/queues/` holds the agent briefs and run logs. `agent-tasks/` is gitignored local scratch (raw agent output, `research-2027/`, SEO reports, reference PDFs): never make a tracked file depend on it.

- `docs/track-map-status.md` — SVG inventory: what's on disk, what's browser-mapped, what's still missing (including calendar events drawn on `tbc.svg`, read from `calendar.json`). Generated: run `npm run gen:map-status` whenever you add an SVG (step 3 above); `npm run check` fails when it is stale.
  Its last section, "FIA Licensed Circuits — Cross-check", is the exception: it is written by hand from the FIA PDF and `gen:map-status` carries it over untouched. It lists the FIA layouts matched to a drawn SVG (A), FIA layouts of tracks we have with no SVG (B), the FIA venues that are **not** in `tracks.json` (C: 63 venues, deliberately not added yet) and tracks with no FIA row (D). When you add a part-C venue to `tracks.json`, move its row into A or B: `npm run check` fails while a part-C slug exists in `tracks.json`. Redo the section when the FIA publishes a new list.
- `docs/event-track-pages-status.md` — 2027 research merge status. Its "Track data gaps" block is generated: it lists which optional `tracks.json` fields are empty, per field and per track. Run `npm run gen:track-gaps` after editing `tracks.json`; `npm run check` fails when it is stale.
- `docs/2027-calendar-status.md` — which series have 2027 rounds in `calendar.json` and which are still outstanding.
- `docs/code-audit-status.md` — what is still open from the November 2026 code audit: rollout checks, decisions for Yann, the data-job list and small code items. Tick items as they're done; delete the file when nothing is left.
- `docs/watch-broadcasters-status.md` — where-to-watch coverage per series and country, the official source for each, and the known gaps. Rights change every season: update it whenever you touch `howToWatch`.
