# Docs index — start here

_Last updated: 2026-12-08 (folder reorganisation; the thread details below are as of 2026-11-27 and need a refresh)_

## The rule

**Everything in git lives in `docs/`. `agent-tasks/` is local scratch and is gitignored whole.**

| Folder | In git? | What goes there |
|---|---|---|
| `docs/` (top level) | yes | Status docs: what is done, what is open, per topic (`*-status.md`) |
| `docs/queues/` | yes | Briefs and run logs for agent jobs (`code-audit.md`, `code-queue.md`, `news.md`, `sessions-queue.md`, `sessions-research.md`) |
| `docs/governance/` | yes | Architecture, ADRs, governance task list and round log |
| `docs/superpowers/` | yes | Specs and plans written before a feature (`specs/`, `plans/`) |
| `agent-tasks/` | **no** | Raw output of agent runs: `out/` (patches, audit evidence), `research-2027/` (350 MB of research), `reports/` (SEO exports), `reference documents/` (FIA PDF) |

Tracked docs may point at `agent-tasks/…` paths for evidence, but never depend on them:
a fresh checkout, a worktree or the other machine does not have that folder.
Worktree sessions write their outputs locally, and Yann copies them back into the main checkout.

Site: **dord.racing** — Astro static build on Cloudflare Workers, data in `data/*.json`
(single source of truth: `data/calendar.json`). Deploy is automatic in CI on every push to `main`.

## The 4 open threads (as of 2026-11-27)

### 1. 2026 season wrap-up (season ended ~Dec 6)
- Session times: items left in `docs/queues/sessions-queue.md` Phase A → `npm run sessions:apply`
- Results: `npm run results:gaps` → `npm run results:brief > b.json` → `npm run results:apply b.json` → `npm run gen:series && npm run check`
- 2 events from audit F-088 need their real results (Atlanta wk 08, Darlington wk 12)

### 2. 2027 data — wave 2 merged (`f5b112a`); follow-ups open
Details: `docs/event-track-pages-status.md` → "Still missing", `docs/2027-calendar-status.md`.
- `istanbul-park` track entry + map SVG (Turkish GP is still `trackSlug: null`)
- **Yann's ruling needed:** wave-2 fact conflicts — red-bull-ring 4.326 vs 4.318 km, watkins-glen 5.552 vs 3.949 km, turn-count diffs, charlotte roval
- 29 roll-of-honour slugs without winners; DRS zones for 18/24 F1 circuits; 12 remaining corner guides; sanya photo; Adelaide MotoGP onboard; 3 date discrepancies vs Wikipedia
- Still missing for 2027 (re-check Dec 2026+): **supercars, erc, eurx, f1a, psc, tcr** calendars; per-GP lap counts (MotoGP, BTCC, FE, Super Formula, IndyCar road); F1 full entry list
- Raw research: `agent-tasks/research-2027/` (local)

### 3. Code audit — code done, data job open
84/95 findings fixed. Open data findings: `docs/code-audit-status.md`; evidence: `agent-tasks/out/AUDIT.md` (local).
- **F-057 (high)** `time`/`date` disagree on 190 events — fix `date` first
- F-058 (45 wrong UTC offsets), F-059 (Rolex 24 / Le Mans date = finish), Le Mans 2027 time vs date
- F-090 data half: 37 TBC 2027 events carry placeholder times → `npm run times:prompt` / `times:apply`
- F-021 (5 rally venues), F-089 (24 result-count mismatches), F-091 (18 bad rows), F-092 (31 name spellings), F-060 (6 standings totals)

### 4. Housekeeping
- Support-series catalog: `docs/queues/sessions-queue.md` Phase B (5 items, findings only, no data edits)
- Broadcasters with no listing yet: `h24eu`, `psc`, `asian-le-mans` (`docs/watch-broadcasters-status.md`)
- SEO exports: `agent-tasks/reports/` (local)

Monetization note: the Plan Your Trip links run through Travelpayouts (on); the
Awin switch stays off: its only merchant, Motorsport Tickets, stopped trading in July 2026.
See the Affiliate links section of CLAUDE.md.

## Where everything lives

| Question | File |
|---|---|
| Project rules, data shapes, commands | `CLAUDE.md`, `.claude/rules/`, `scripts/README.md` |
| What DORD is for, how it looks, what to protect | `docs/PRODUCT.md`, `docs/DESIGN.md`, `docs/SECURITY.md` |
| The numbers we are moving | `docs/SCOREBOARD.md` |
| Who merges what | `REVIEW.md` |
| Weekly results/times/standings loop | `README.md` → "The weekly loop" |
| Weekly social posts (`npm run social`) | `docs/social-posts.md` |
| Weekly results article (Monday scheduled task) | `docs/queues/weekly-recap.md` |
| Dakar Rally posts during the race | `docs/queues/dakar.md` |
| Blog: writing a road trip | `docs/queues/road-trips.md` |
| Newsletter (Turso + Resend today; CF-native option parked — see `CLAUDE.md` → Deployment) | `workers/newsletter.ts`, `db/schema.sql`, `src/pages/api/{subscribe,confirm,unsubscribe}.ts` |
| 2027 research + merge status | `docs/event-track-pages-status.md`, `docs/2027-calendar-status.md` |
| Event/track page UI | `docs/pages-ui-status.md` |
| Track map inventory (generated) | `docs/track-map-status.md` |
| Empty `tracks.json` fields (generated block) | `docs/event-track-pages-status.md` → "Track data gaps" |
| Where-to-watch data | `docs/watch-broadcasters-status.md` |
| Audit: open findings vs evidence | `docs/code-audit-status.md` (tracked) / `agent-tasks/out/AUDIT.md` (local) |
| Audit brief and run log | `docs/queues/code-audit.md`, `docs/queues/code-queue.md` |
| Session-times queue and brief | `docs/queues/sessions-queue.md`, `docs/queues/sessions-research.md` |
| Why the code is shaped this way | `docs/governance/ARCHITECTURE.md` + `docs/governance/adr/` |
| Open code tasks | `docs/governance/TASKS.md` (only T-06 open, data-only) |
| Governance round log | `docs/governance/PROGRESS.md` |
| Feature specs and plans | `docs/superpowers/specs/`, `docs/superpowers/plans/` |
