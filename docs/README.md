# Docs index — start here

_Last updated: 2026-12-24 (open work checked against the data that day)_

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

## Open work

Checked on 2026-12-24. Delete a line when it is done. Goals being measured are in `docs/SCOREBOARD.md`.

### Data
- **2027 race times:** 231 of 281 events still read TBC. They show a time only when an official source publishes one. `npm run times:prompt` / `times:apply`
- **TCR World Tour:** no 2027 calendar in `calendar.json` (none published when last checked). Every other series with 2026 rounds has its 2027 rounds
- **ERC 2027, no official base town yet:** "Rally Six Cities North of Portugal" and "Rally d'Italia Sardegna" still show the WRC rally's town (audit F-021, `docs/code-audit-status.md`)
- **Track maps:** the five one-off events (Race of Champions 9 Jan, Dakar, Isle of Man TT, Pikes Peak, Goodwood) are still on `tbc.svg` (`docs/track-map-status.md`)

### Content
- **F1 Academy:** the teams table is still the 2026 one (drivers mostly unannounced)
- **MotoGP:** the series text still says 1000cc; 2027 is 850cc
- **BTCC:** the series text still says "69th season in 2026" (Yann's to change)
- **Where to watch:** no listing for `h24eu`, `psc`, `asian-le-mans` (`docs/watch-broadcasters-status.md`)

### Tracks
- **Watkins Glen:** shows 3.949 km, but its lap record is an IndyCar lap of the longer Boot course. Check the length and add layouts if needed
- **Istanbul Park:** no corner guide, photos or onboard video. Sanya has no photo
- **Research conflicts never ruled on:** Red Bull Ring length (site: 4.318 km, one source 4.326), some turn counts, no Charlotte Roval layout (`docs/event-track-pages-status.md`)
- Other empty `tracks.json` fields: generated block in `docs/event-track-pages-status.md`

### Low priority
- **Support series:** most entries in `data/supportSeries.json` are unverified for 2027; the site does not read the file yet (`docs/queues/sessions-queue.md` Phase B)

Monetization note: the Plan Your Trip links run through Travelpayouts (on); the
Awin switch stays off: its only merchant, Motorsport Tickets, stopped trading in July 2026.
See `.claude/rules/growth.md` → Affiliate links.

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
| Newsletter (Turso + Resend today; CF-native option parked — see `.claude/rules/deploy.md`) | `workers/newsletter.ts`, `db/schema.sql`, `src/pages/api/{subscribe,confirm,unsubscribe}.ts` |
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
