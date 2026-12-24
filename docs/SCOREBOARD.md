# Scoreboard

The numbers DORD is trying to move. The `improve` skill takes the first open line. Yann sets the order.

| | Goal | How to measure | Now |
|---|---|---|---|
| [ ] | Every 2027 fact error found after going live has a check behind it | Fix PRs since the last round, compared with `scripts/check-*.mjs` | Not measured |
| [ ] | More search clicks a month | Search Console, last 28 days (Yann exports) | About 250 (Sept to Dec 2026) |
| [ ] | More newsletter subscribers | Count in Turso (Yann) | 1 (Nov 2026) |
| [ ] | A week link (`/#week-12`) opens at that week | Open it in a fresh tab: the page should be scrolled to the week | Stays at the top: `filterStateToURL()` in `main.js` drops the hash before it is read (24 Dec 2026) |

## Done

| | Goal | How to measure | Result |
|---|---|---|---|
| [x] | Every page passes in a real browser | `npm run build && npm run verify -- --all` | 760 of 760 (24 Dec 2026). Keep it there |
| [x] | Home page HTML under 60 KB gzipped | `npm run build` (fails over budget) | 101 KB → 51.6 KB (24 Dec 2026, PR 69) |
