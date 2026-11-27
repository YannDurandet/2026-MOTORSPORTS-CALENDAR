# Sessions queue

Read `agent-tasks/sessions-research.md` first. Work top to bottom. Tick `[x]` when the patch
passes the dry run. Mark `[~] blocked YYYY-MM-DD <reason>` when no allowed source has it yet.

Run summary (write here when you stop):
- (none yet)

## Phase A: remaining 2026 rounds (timetables are published now)

Copy `series`, `title` and `weekLabel` exactly as written. "Existing time" is what the site
shows today and must not change.

- [ ] f1 | Las Vegas GP | WEEK 47 • NOV 19-22 | 2026-11-22 | QUALI 05:00, RACE 05:00 | support: none on the event
- [ ] f1a | Rd 7: Las Vegas (Finale) | WEEK 47 • NOV 19-22 | 2026-11-22 | RACES 00:00 | check the 00:00 against the official F1 Academy timetable and report in notes
- [ ] motogp | Portuguese Grand Prix | WEEK 47 • NOV 19-22 | 2026-11-22 | RACE 14:00 | all classes on the weekend (Moto2, Moto3 and any other) are NOT sub rows yet: list them in notes
- [ ] sf | Suzuka II | WEEK 47 • NOV 19-22 | 2026-11-22 | RACE 05:00
- [ ] tcr | Macau (Season Finale) | WEEK 47 • NOV 19-22 | 2026-11-22 | R1 05:15, R2 09:00
- [ ] f1 | Qatar GP | WEEK 48 • NOV 27-29 | 2026-11-29 | QUALI 19:00, RACE 17:00 | sub badge: f2
- [ ] motogp | Valencian Community GP (Finale) | WEEK 48 • NOV 27-29 | 2026-11-29 | RACE 14:00
- [ ] f1 | Abu Dhabi GP | WEEK 49 • DEC 03-06 | 2026-12-06 | QUALI 15:00, RACE 14:00 | sub badge: f2
- [ ] supercars | bp Adelaide Grand Final | WEEK 49 • DEC 03-06 | 2026-12-06 | SAT R 05:30, SUN R 05:35
- [ ] eurx | World Cup: Jakarta | WEEK 49 • DEC 03-06 | 2026-12-06 | SAT-SUN 07:00
- [ ] supercars | Penrite Oil Sandown 500 | WEEK 46 • NOV 11-15 | 2026-11-15 | RACE 01:00 | only if the weekend has not finished when you run
- [ ] asian-le-mans | Rounds 1–2: Paul Ricard | WEEK 46 • NOV 11-15 | 2026-11-15 | FRI–SUN | only if the weekend has not finished when you run

Out of scope for now: WRC rallies (stage-based schedules need a different format).

## Phase B: support-series catalog (no calendar edits; edit nothing, write findings)

For each item write `agent-tasks/out/catalog-<slug>.md`: the official source URL, which parent
weekends it runs at (exact event titles from `data/calendar.json`), and the date you checked.
Source rules from the spec apply. Start with `data/supportSeries.json` entries marked
`unverified` or `partial`.

- [ ] imsa | mx5-cup | 2026 remaining rounds and 2027 schedule (mx-5cup.com)
- [ ] imsa, wec | mustang-challenge-na | 2026 rounds and 2027 schedule
- [ ] imsa | vp-racing-sportscar-challenge | 2026 rounds and 2027 schedule
- [ ] imsa | ferrari-challenge-na, lamborghini-super-trofeo-na, porsche-carrera-cup-na | which IMSA weekends, 2026 and 2027
- [ ] imsa | toyota-gr-cup-na | does it support any IMSA, WEC or IndyCar weekend
- [ ] nascar | O'Reilly Auto Parts Series and Craftsman Truck Series | official names and which Cup weekends
- [ ] motogp | every class on the 2027 weekends
- [ ] wsbk | every support class on the 2027 rounds
- [ ] indycar | Indy NXT 2027 and any other support series
- [ ] f1 | F2 and F3 2027 weekends vs the repo's 2027-calendar-status.md

## Phase C: recurring (run every few weeks)

Check each series below for newly published 2027 weekend timetables. Log what you found and
the date in `agent-tasks/out/2027-watch.md`. Produce patches only for events whose official
timetable is published.

- [ ] Series with TBC 2027 times: f1, motogp, nascar, indycar, wsbk, dtm, nls, gtwca, bgt, igtc, h24eu
- [ ] Series with no 2027 calendar yet: supercars, erc, eurx, f1a, psc, tcr
