# Scoreboard

The numbers DORD is trying to move. The `improve` skill takes the first open line. Yann sets the order.

| | Goal | How to measure | Now |
|---|---|---|---|
| [ ] | Home page HTML under 60 KB gzipped | `gzip -c dist/client/index.html \| wc -c` | 101 KB, 1.06 MB unzipped (24 Dec 2026) |
| [ ] | Every 2027 fact error found after going live has a check behind it | Fix PRs since the last round, compared with `scripts/check-*.mjs` | Not measured |
| [ ] | More search clicks a month | Search Console, last 28 days (Yann exports) | About 250 (Sept to Dec 2026) |
| [ ] | More newsletter subscribers | Count in Turso (Yann) | 1 (Nov 2026) |

## Done

| | Goal | How to measure | Result |
|---|---|---|---|
| [x] | Every page passes in a real browser | `npm run build && npm run verify -- --all` | 760 of 760 (24 Dec 2026). Keep it there |
