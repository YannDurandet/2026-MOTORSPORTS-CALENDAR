# Docs index — start here

_Last updated: 2026-11-27_

The repo keeps its plan in two places, by design:

- **`docs/`** — tracked: durable status, decisions, ADRs. This folder.
- **`agent-tasks/`** — the live queues. The top-level `*.md` files are tracked
  (`DASHBOARD.md`, `code-audit.md`, `code-queue.md`, `sessions-queue.md`,
  `sessions-research.md`); the bulky raw output (`out/`, `reports/`,
  `research-2027/`, `reference documents/`) is gitignored and stays local.

## The 4 open threads (2026-11-27)

1. **2026 season wrap-up** (season ends ~Dec 6) — session times:
   `agent-tasks/sessions-queue.md` Phase A; results via the weekly loop in
   `README.md`; 2 events from audit F-088 still need their real results.
2. **2027 data** — wave 2 merged (`f5b112a`); what remains:
   `docs/event-track-pages-status.md` → "Still missing", `docs/2027-calendar-status.md`.
   Raw research: `agent-tasks/research-2027/` (local).
3. **Code audit data job** — 84/95 findings fixed; the open data findings:
   `docs/code-audit-status.md`; full evidence: `agent-tasks/out/AUDIT.md` (local).
4. **Housekeeping** — support-series catalog: `agent-tasks/sessions-queue.md` Phase B;
   broadcasters with no listing: `docs/watch-broadcasters-status.md`.

Monetization note: the Plan Your Trip links run through Travelpayouts (on); the
Awin switch (Motorsport Tickets only) stays off until that programme is approved.
See the Affiliate links section of CLAUDE.md.

## Where everything lives

| Question | File |
|---|---|
| Project rules, data shapes, commands | `CLAUDE.md`, `scripts/README.md` |
| Weekly results/times/standings loop | `README.md` → "The weekly loop" |
| Newsletter (Turso + Resend today; CF-native option parked — see `CLAUDE.md` → Deployment) | `workers/newsletter.ts`, `db/schema.sql`, `src/pages/api/{subscribe,confirm,unsubscribe}.ts` |
| One-page dashboard (local flavor) | `agent-tasks/DASHBOARD.md` |
| 2027 research + merge status | `docs/event-track-pages-status.md`, `docs/2027-calendar-status.md` |
| Event/track page UI | `docs/pages-ui-status.md` |
| Track map inventory (generated) | `docs/track-map-status.md` |
| Empty `tracks.json` fields (generated block) | `docs/event-track-pages-status.md` → "Track data gaps" |
| Where-to-watch data | `docs/watch-broadcasters-status.md` |
| Audit: open findings vs evidence | `docs/code-audit-status.md` (tracked) / `agent-tasks/out/AUDIT.md` (local) |
| Session-times queue | `agent-tasks/sessions-queue.md` |
| Why the code is shaped this way | `docs/governance/ARCHITECTURE.md` + `docs/governance/adr/` |
| Open code tasks | `docs/governance/TASKS.md` (only T-06 open, data-only) |
| Governance round log | `docs/governance/PROGRESS.md` |
