# Code Audit Status

_Last updated: 2026-12-14_

What is still open after the November 2026 code audit. The audit found 95
issues (F-001 … F-095); 84 are fixed, in the same merge as this file. The full
evidence for every finding is in `agent-tasks/out/AUDIT.md` and the run log in
`docs/queues/code-queue.md` (the evidence file is local only: `agent-tasks/` is gitignored).

Tick items here as they are done, and delete the file once every box is ticked.

## 3. Data job (`data/*.json`)

Code was not allowed to touch the data, so these wait for a data pass. Each one
names the exact events in `agent-tasks/out/AUDIT.md`; `agent-tasks/out/audit-data.mjs`
lists them.

- [x] **F-057 (high)** `time` and `date` disagreed for 190 of the 313 events that
      show a clock time. Fixed 2026-12-09: every 2027 row was checked (WEC and Super
      Formula `time` had been typed in UTC, the 2027 BTCC times in UK time; `date`
      was right for all of them). 2026 rows, all already run, were made to agree by
      rule, not re-researched: a `time` typed in UTC was converted, Porsche Supercup
      and F1 Academy kept their `time` (their `date` was the F1 race), the rest kept
      `date`, and multi-race rows moved `date` to the nearest race they list.
      `npm run check` (`date-paris-time`) now fails when the two disagree.
- [x] **F-058** 45 `date` values carried a UTC offset Paris doesn't have on that day.
      Fixed 2026-12-09: all rewritten in Paris time (NASCAR's summer `+01:00` kept its
      wall clock, circuit offsets kept their instant). Enforced by the same check.
- [x] **F-059** Rolex 24 (2026, 2027) and Le Mans 2026: `date` was the finish.
      Fixed 2026-12-09: `date` is now the Saturday start.
- [ ] **F-090 (data half)** about 152 TBC events in 2027 carry an invented clock
      time in `date`. The code now treats TBC events as all-day. 2026-11-19:
      `npm run times:carry -- --write` filled 112 of the 149 TBC events from their
      2026 edition (same series+title, else unique series+track) and set `date` to
      the race's Paris time — placeholders, not research. 37 remain TBC (new 2027
      rounds with no 2026 counterpart, e.g. Turkish GP, the NASCAR playoff rounds)
      plus the 3 in 2026; replace with `npm run times:prompt` / `times:apply` as
      real times are announced.
      2026-12-14 (Yann's call): every 2027 placeholder that no official source
      confirms was set back to TBC (136 rows; `date` keeps its clock for ordering).
      Times with digits in 2027 are now only official ones: F1, MotoGP (standard
      schedule), FE Mexico City, Rolex 24 (imsa.com: 1:40 PM ET), Daytona 500
      (nascar.com: 2:30 PM ET), Race of Champions (raceofchampions.com: 19:00 NZDT
      both days). Not yet published on 14 Dec: NASCAR (beyond Daytona), IndyCar,
      IMSA (beyond Daytona), FE (beyond Mexico), Bathurst 12h. The WEC and ELMS
      2027 race pages show race times, but the ELMS ones carry last year's dates,
      so neither counts as official yet.
- [ ] **F-021** ERC rounds share a flag file with a WRC round, so they showed the
      WRC rally's name and town. 2026-12-14: `venue` added to six rows from official
      sources: Andalusia 2026 + 2027 (Córdoba, FIA calendar), Royal Rally of
      Scandinavia 2026 + 2027 (Karlstad service park, ercroyalrally.com), Rally di Roma
      Capitale 2026 (HQ at EUR, Rome, rallydiromacapitale.it), Portugal 2026 (HQ and
      service park in Fafe, the rally's supplementary regulations). Still open, no
      official base town yet: ERC 2027 "Rally Six Cities North of Portugal" (shows WRC
      Portugal's Matosinhos) and ERC 2027 Rally d'Italia Sardegna (shows Alghero).
- [x] **F-088 (data half)** two NASCAR events carry the result of a later race at
      the same track, so `/results` lists two races twice. Fixed 2026-11-19: the wrong
      rows were removed from 2026 "Atlanta Motor Speedway" (wk 08) and "Goodyear 400
      (Darlington)" (wk 12); the later events keep their own correct copies. The two
      events now show up in `npm run results:gaps` and need their real results.
- [x] **F-089** 24 raced events had a different number of results than the races
      their row announces. Fixed 2026-12-14: missing races added (F1 sprints at
      Silverstone, Zandvoort, Singapore; WorldSBK Superpole races at Donington and
      Magny-Cours; GTWCE Brands Hatch R2; Formula E Tokyo and London R1; Supercars
      Sydney R1/R3, Melbourne R1–R4, Perth R1–R3, with corrected dates). GTWCA Sonoma
      had the wrong winner (now Stephens/Grenier, JMF, 28 Mar). The rest were rows
      whose `time` promises more races than ran, results already right: GTWCA's 2026
      rounds are single 3-hour races, GTWCE Nürburgring was one race, IndyCar Road
      America and Mid-Ohio were single races despite "(R1 & R2)" in the title, Taupō
      lost Sunday to a cyclone (its race ran in Christchurch, hence 4 there), The Bend
      is one 500 km race, Gold Coast had two races, TCR's Asian rounds had three.
      Those `time` strings were corrected the same day (IndyCar titles renamed with
      their `slug` pinned).
- [x] **F-091** 18 result rows were incomplete or the wrong shape for their series.
      Fixed 2026-12-10: missing co-drivers (ERC Andalusia, Scandinavia) and teams
      (PSC Spa, Budapest, NASCAR North Wilkesboro, TCR Korea R2) looked up; rally
      rows moved `team` to `manufacturer`; endurance rows moved `winner` to a
      `winners` array. BGT Snetterton carried Collard's Donington win: replaced with
      its two real races (both Optimum McLaren). NLS4 2026 stays without a winner
      (abandoned, it has a note). `npm run check` (`result-shape`) now enforces it.
- [x] **F-092** 31 winner names were written two ways (initials, accents, spelling).
      Fixed 2026-12-10: one spelling per driver across every result row (54 values),
      initials written out, two real errors corrected (Graeme → Griffin Peebles,
      Cory → Corey Heim). Left as is: "Manny Perez Companc" (GTWCA Barber), which
      may be Matías Pérez Companc; not confirmed.
- [x] **F-060** standings totals disagree with the calendar for six series, and two
      series have tables at different rounds. Totals fixed 2026-12-10: MotoGP 22/22,
      Supercup 8/8, ELMS 6/6, WorldSBK 12/12, DTM out of 8, F1 Academy after round 5
      of 6 (Jeddah was cancelled). Final tables 2026-12-14: F1 Academy (f1academy.com),
      IndyCar manufacturers (indycar.com: points were already final, wins/poles note
      corrected to Honda 10/13, Chevrolet 8/5), Super Formula (built from the official
      Rd 11 and Rd 12 classifications and qualifying; the top five match the
      published ranking exactly). DTM manufacturers
      (dtm.com, Mercedes-AMG 440) and GTWCA pro-am drivers and academy (SRO standings,
      season 2026) done the same day from the official pages.
- [x] Le Mans 2027: `time` said FRI › SAT; the race is 12–13 June 2027, now SAT › SUN (fixed 2026-12-09).
- [x] WRC's blurb in `seriesContent.json` said "five continents"; the 2026 rallies
      span four (Europe, Africa, Asia, South America). Fixed 2026-11-19 (tagline +
      description now say four).
