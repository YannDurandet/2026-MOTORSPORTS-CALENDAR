# DORD dashboard — one page, local only

_Last refreshed: 2026-11-27 (CET). This file lives in `agent-tasks/`, whose top-level
`*.md` files are tracked (only `out/`, `reports/`, `research-2027/` and
`reference documents/` are gitignored). Index of everything: `docs/README.md`.
Refresh the date when you update it._

Site: **dord.racing** — Astro static build on Cloudflare Workers, data in
`data/*.json` (single source of truth: `data/calendar.json`). Deploy: automatic
in CI on every push to `main`.

## Health right now

- `npm run check` — **passes, 0 errors** (2026-11-26)
- `npm run build` — passes
- Deploy — automatic on push to `main`; daily build runs 05:00 UTC
- Working tree clean; local `main` is ahead of `origin/main` (not pushed, on purpose)

## The 4 open threads

### 1. 2026 season wrap-up (finishes ~Dec 6)
Remaining weekends: **Qatar GP + Valencia GP (Nov 29)**, **Abu Dhabi + Adelaide + Jakarta (Dec 6)**.

- Session times: items left in `agent-tasks/sessions-queue.md` Phase A → `npm run sessions:apply`
- Results: `npm run results:gaps` → `npm run results:brief > b.json` → `npm run results:apply b.json` → `npm run gen:series && npm run check`
- 2 events from audit F-088 now correctly show in `results:gaps` and need their real results (Atlanta wk 08, Darlington wk 12)

### 2. 2027 data — wave 2 MERGED (`f5b112a`, 2026-11-27); follow-ups open
Page rework (`ec20c49`) and the wave-2 merge are both in `main`. What remains
(details: `docs/event-track-pages-status.md` → "Still missing"):

- `istanbul-park` track entry + map SVG (Turkish GP is still `trackSlug: null`)
- **Yann's ruling needed:** wave-2 fact conflicts — red-bull-ring 4.326 vs 4.318 km,
  watkins-glen 5.552 vs 3.949 km, turn-count diffs, charlotte roval
- 29 roll-of-honour slugs without winners; DRS zones for 18/24 F1 circuits;
  12 remaining corner guides; sanya photo; Adelaide MotoGP onboard;
  3 date discrepancies vs Wikipedia

Raw files: `agent-tasks/research-2027/out/` (local). Still missing for 2027
(re-check Dec 2026+): **supercars, erc, eurx, f1a, psc, tcr** calendars; per-GP lap
counts (MotoGP, BTCC, FE, Super Formula, IndyCar road); F1 full entry list
(expected Dec 2026).

### 3. Code audit — code done, data job open
84/95 findings fixed and live. Open data findings (details: `docs/code-audit-status.md`,
evidence: `agent-tasks/out/AUDIT.md`):

- **F-057 (high)** `time`/`date` disagree on 190 events — fix `date` first
- F-058 (45 wrong UTC offsets), F-059 (Rolex 24 / Le Mans date = finish), Le Mans 2027 time vs date
- F-090 data half: 37 TBC 2027 events still carry placeholder times → `npm run times:prompt` / `times:apply`
- F-021 (5 rally venues), F-089 (24 result-count mismatches), F-091 (18 bad rows), F-092 (31 name spellings), F-060 (6 standings totals)

### 4. Housekeeping scraps
- Support-series catalog: `agent-tasks/sessions-queue.md` Phase B (5 items, findings only, no data edits)
- Broadcasters with no listing yet: `h24eu`, `psc`, `asian-le-mans` (`docs/watch-broadcasters-status.md`)
- SEO exports to read when bored: `agent-tasks/reports/`

## Needs you (Yann) right now

One decision: the wave-2 fact conflicts in thread 2 (track lengths / turn counts).
Otherwise the next real tasks are thread 1 (remaining 2026 session times + results)
or the 2027 follow-ups. The audit-status cleanup is committed (`e398ed7`).

## Where the details live

| Question | File |
|---|---|
| Start here — index of all of the below | `docs/README.md` |
| Full project notes, data shapes, commands | `CLAUDE.md`, `scripts/README.md` |
| 2027 research status + merge queue | `docs/event-track-pages-status.md`, `docs/2027-calendar-status.md` |
| Event/track page features | `docs/pages-ui-status.md` |
| Audit findings evidence | `agent-tasks/out/AUDIT.md` (local), `docs/code-audit-status.md` (committed) |
| Session times queue | `agent-tasks/sessions-queue.md` (local) |
| Broadcaster coverage | `docs/watch-broadcasters-status.md` |
| Weekly results/times/standings loop | `README.md` → "The weekly loop" |
