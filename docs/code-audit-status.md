# Code Audit Status

_Last updated: 2026-11-19_

What is still open after the November 2026 code audit. The audit found 95
issues (F-001 … F-095); 84 are fixed, in the same merge as this file. The full
evidence for every finding is in `agent-tasks/out/AUDIT.md` and the run log in
`docs/queues/code-queue.md` (the evidence file is local only: `agent-tasks/` is gitignored).

Tick items here as they are done, and delete the file once every box is ticked.

## 3. Data job (`data/*.json`)

Code was not allowed to touch the data, so these wait for a data pass. Each one
names the exact events in `agent-tasks/out/AUDIT.md`; `agent-tasks/out/audit-data.mjs`
lists them.

- [ ] **F-057 (high)** `time` and `date` disagree for 190 of the 313 events that
      show a clock time (31 still to run). `date` is what countdowns, feeds and the
      newsletter use, so fix `date` first.
- [ ] **F-058** 45 `date` values carry a UTC offset Paris doesn't have on that day.
- [ ] **F-059** Rolex 24 (2026, 2027) and Le Mans 2026: `date` is the finish, not
      the start. Until fixed, the Le Mans 2026 feed entry runs Sunday to Monday.
- [ ] **F-090 (data half)** about 152 TBC events in 2027 carry an invented clock
      time in `date`. The code now treats TBC events as all-day. 2026-11-19:
      `npm run times:carry -- --write` filled 112 of the 149 TBC events from their
      2026 edition (same series+title, else unique series+track) and set `date` to
      the race's Paris time — placeholders, not research. 37 remain TBC (new 2027
      rounds with no 2026 counterpart, e.g. Turkish GP, the NASCAR playoff rounds)
      plus the 3 in 2026; replace with `npm run times:prompt` / `times:apply` as
      real times are announced.
- [ ] **F-021** five rally rounds show another rally's name and town: give them a
      researched `venue` field.
- [x] **F-088 (data half)** two NASCAR events carry the result of a later race at
      the same track, so `/results` lists two races twice. Fixed 2026-11-19: the wrong
      rows were removed from 2026 "Atlanta Motor Speedway" (wk 08) and "Goodyear 400
      (Darlington)" (wk 12); the later events keep their own correct copies. The two
      events now show up in `npm run results:gaps` and need their real results.
- [ ] **F-089** 24 raced events have a different number of results than the races
      their row announces.
- [ ] **F-091** 18 result rows are incomplete or the wrong shape for their series.
- [ ] **F-092** 31 winner names are written two ways (initials, accents, spelling).
- [ ] **F-060** standings totals disagree with the calendar for six series, and two
      series have tables at different rounds.
- [ ] Le Mans 2027: `time` says FRI › SAT but `date` is the Saturday start.
- [x] WRC's blurb in `seriesContent.json` said "five continents"; the 2026 rallies
      span four (Europe, Africa, Asia, South America). Fixed 2026-11-19 (tagline +
      description now say four).
