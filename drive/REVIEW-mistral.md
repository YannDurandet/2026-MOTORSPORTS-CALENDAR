# DORD Drive — fresh-session review (session 3, Mistral Vibe)

Reviewed `drive/` as pull request 74 stands on this branch: `claude/project-thread-r8847t` at
`1e663c9` (PR 74's head `5ca8a17` plus the two round-2 commits for boxes 1a/1b, `2bfea41` and
`1e663c9` — career and the Sotteville kart track are in scope, so the tip was reviewed, not just the
PR head). Read-only: no code changed.

Ran on that tree: `node drive/test.mjs` → ends `ok` (exit 0); `node drive/tools/sweep.mjs` → exit 0,
every menu track × car × dry/wet finishes, nothing not-a-number, nobody put back on the road
(40-car one-lap races included). No browser was available in this session, so the menu, gamepad,
touch, night, podium and editor paths were verified by reading the code, not by playing; the
three.js-free logic was also exercised in Node where noted.

Findings are real bugs only, worst first. `file:line` is under `drive/public/` unless said
otherwise. Certainty: **certain** = verified in code (and usually by running the logic in Node),
**likely** = code path clear, not driven by hand, **possible** = needs a specific stored value or
input.

**Status, 29 December:** 1 to 4 are fixed on `claude/project-thread-r8847t`. Everything from 5 down is
**left**: not looked at while combining the branches.

## 1. A race started with "Qualifying" never starts — certain, critical

`js/main.js:1989` — `if (quali) return qualiDrive(dt);` is the first line of `race()`, but `quali` is
only ever cleared in `endRace()` (`main.js:967`). `dismissQuali()` (`main.js:1978-1984`) sets
`quali.sheet = false` and never `quali = null`. So after the timesheet is dismissed (any key/tap/
gamepad button), every frame still goes to `qualiDrive()`: the start lights never run
(`raceday.wait()` is below the early return), `race.step()` never runs, so rivals are frozen on the
grid and no flag or result ever comes. Worse, `qualiDrive()` keeps calling `timer.update`, so each
further lap the player completes re-runs `endQualifying()` (`main.js:1959-1975`), which calls
`race.grid(times)` and teleports the whole field back to the grid mid-drive.

Trigger: Race (or a season/career round) → Setup → Start = "Qualifying" → drive the lap → press any
key on the timesheet. Same after pause-menu "Skip qualifying" (`main.js:1545` → `endQualifying(null)`).
`test.mjs:941-967` only exercises `qualifyingTimes`/`race.grid` at the `race.js` level, which is why
the suite passes while this flow is broken.

## 2. The career's "Race" button is permanently disabled — certain, critical

`index.html:363` — `<button id="career-go" … disabled>`. The only code that ever clears `disabled` is
`$('go').disabled = $('season-go').disabled = true/false` (`main.js:512`, `main.js:563`); nothing
anywhere sets `$('career-go').disabled = false` (grep over all of `js/`). `menu.stops()` filters
disabled elements (`menu.js:79`) and `.click()` on a disabled button is a no-op, so on the career
screen Enter, ↑↓, gamepad A and mouse all do nothing once "Start over" is hidden; the only reachable
button is "Start over" again (`main.js:1179`). No career race can ever be started, although the hint
says "Enter race" (`main.js:1247`) and `career.js` itself is tested and fine.

Trigger: Title → Career → "Start over" (twice) → try Race / Enter / A / click.

## 3. The result screen re-scores a career race every second, corrupting the save — certain, high

`js/main.js:2065-2069` — while `mode === 'result'` (and `race()` keeps running in that mode,
`main.js:2102`), every 1 s of `raceTime` calls `score(order)`. The season branch is idempotent
(`season.results[roundAt] = order`, `main.js:1094`), but the career branch calls
`scoreRound()`, which does `career.results[at].push(order)` (`js/career.js:79`) — an append, every
second the player spends reading the result. After an "unlocked", the phantom orders land in the
*new* stage's table; after an "again", the just-reset stage immediately gets a phantom round. Once
`results[at].length` passes the stage's round count, `restoreCareer` (`career.js:99-101`) rejects
the whole stored career, so **the next reload wipes career progress**. Related: `placeOf`
(`career.js:84-88`) returns 0 when "YOU" is missing and `0 <= TOP` unlocks a stage.

Trigger: finish any career race, stay on the result screen a few seconds, then reload.

## 4. Rivals box at every line crossing from their stop lap on, not once — certain, major

`js/race.js:469-471` — `crossed()` re-arms a stop whenever `entry.timer.laps >= entry.stopLap`, and
`stopLap` (`race.js:213`) is never cleared, so from that lap on a rival pits at *every* line, each
stop costing `PIT_TIME` 6.5 s, even on fresh tyres. Verified in Node: with `stopLap = 3` in a
10-lap race each rival made 6-7 stops. This wrecks the one-stop strategy box 3 designed for
10-20-lap races (and career stage 2, karts at 10 laps), and contradicts the README ("rivals stop on
different laps").

Trigger: any race of 10+ laps with rivals; watch the dash/pit lane after a rival's stop lap.

## 5. An old or partial drawn-track save can blank the whole game — likely, high when hit

`js/main.js:419` accepts a stored drawing if `line.length > 2 && saved.d`, but does not require
`start`; `enrol(drawing)` then calls `picture(card, d, start)`, which reads `start[0]`/`start[1]`
(`main.js:404-405`) at module top level, outside any try/catch. A save written by a version before
`start` existed (or truncated) therefore throws while `main.js` loads → blank page until the
`dord-drive.drawing` key is cleared by hand. A save without `d` is silently dropped instead — the drawn
track and its records become unreachable, contradicting "the last track drawn is kept".

Trigger: reload with an older/truncated `dord-drive.drawing` in localStorage.

## 6. On the result screen the game's own keys do nothing — likely, medium

`onDrive` returns unless `mode === 'menu'` (`main.js:1484`), and `actions.exit` in `mode ===
'result'` falls through to `pause()`, which returns unless mode is drive/race (`main.js:852-853`).
So Esc, Enter, Space and the arrows are dead on the result screen; only Tab+Enter on a focused
button, the mouse, or a gamepad (`main.js:1420-1426`) leave it. The README says "the keys, a gamepad
and a mouse all work it".

Trigger: finish a race on keyboard alone, press Esc/Enter/arrows.

## 7. Stored-lap replay ignores `BUILD` and never goes by the samples after a bump — likely, medium (private copy)

`js/telemetry.js:105-126` `replay()` re-runs the stored keys for all `lap.steps` and never reads
`lap.samples` or the `bump` events, although the file header (`:8`) and README say a race lap replays
only up to its first `bump`. `head.build` is written (`telemetry.js:47`) but read nowhere, so a lap
stored before a `BUILD` raise replays with the new physics/track code — wrong replays with no warning,
contradicting "a stored lap only replays with the code it was driven on". Only the private playable
copy stores laps, so the public site is unaffected.

Trigger: in the private copy, read any pre-`BUILD`-change lap (or any bumped race lap) through
`replay(lap, track, seen)`.

## 8. Season and career silently ignore every "Start" choice except Qualifying — likely, low

`main.js:931` maps the season's grid to `grid === 'qualifying' ? 'qualifying' : 'quali'`, and
`career.js:59` does the same for career rounds, while the setup screen still offers Random and
P1…P40. Picking Random or P5 in a season/career starts on pace anyway.

Trigger: Season → setup → Start = Random or P5 → the race starts on your best lap regardless.

## 9. A season save is discarded wholesale when one menu track disappears — possible, low

`js/season.js:38` requires every stored track id to still be on the menu; one removed/renamed track
returns null and the whole season (all progress) is dropped silently. Same shape in `career.js:100`
(stages are re-validated). Related: `resume()` (`main.js:2351-2366`) calls `begin(kept.kind)` without
checking that the season/career restored, so a hot reload mid-season with an invalidated save throws
inside `begin` and is only logged.

Trigger: start a season, then load a version whose menu no longer lists one of its tracks.

## 10. A stored ghost is shape-checked but not content-checked — possible, low

`js/ghost.js:49-56` `unpackLap` accepts any JSON with `time > 0` and `samples.length > 1`; rows are never
checked to be four numbers. A corrupt or differently-shaped `dord-drive.ghost.*` value flows into
`poseAt` and `profileOf`/`timeAt` (`js/timing.js:13-40`) → NaN ghost car and a NaN gap/predicted lap on
the dash (`main.js:2333` stores, `main.js:601` loads). No crash.

Trigger: corrupt/hand-edit a stored ghost, then load that track/car.

## 11. The truck's governor cuts the drive, not the speed — likely, low

`js/physics.js:164` only suppresses engine push once `ahead >= P.limit` (`cars.js:177`), so gravity
and reduced drag while drafting still accelerate past 160 km/h. Simulated in Node: 160.15 km/h on a
25% downhill, 164.25 km/h downhill with a full tow. The README says "its governor holds it at 160
km/h".

Trigger: drive the truck downhill (Wellington, Lisbon, San Francisco, DORD Ring) or slipstream downhill.

## Checked, no bug found

- Rewind itself (`js/rewind.js`) is sound, including rewinding across the line and "a rewound lap is
  not counted" (`main.js:1922-1924`, `2315-2322`); resume's `RESUME` version gate works and
  `restoreField` repairs the two JSON-losing infinities (`js/resume.js:19,30-31`).
- 40-car grids: slots stay on the road and non-overlapping down to 700 m tracks (`race.js:196-201`),
  qualifying grids included; `qualifyingTimes` puts a skipped lap last; pit-stop lifecycle always
  ends with fresh tyres; `rescue` never strands a rival (all verified in Node sims).
- Physics: randomized-input runs (all cars × wet/dry, handbrake, wall slams, spins) stay finite; tyre
  wear clamps to [0,1]; spins always end; lap timer handles reversing over the line.
- Menu flow has no dead-end (`menu.js:17-31`); `?track=`/`?car=`/`?weather=` unknowns fall back safely
  (`main.js:77-81, 2427`); every `JSON.parse` of stored data is guarded except the `enrol` path in
  finding 5; gamepad button indices match the standard mapping (`js/gamepad.js:7`); tilt fallback
  arrows appear when no sensor speaks (`main.js:2305-2312`).
- Medal thresholds (1 %/4 %/10 % off the pilot lap), season points and countback, career unlock
  rules in isolation, sector colouring, drift chaining and the co-driver's corner runs are all
  consistent with the README; `data/medals.json` and `data/outlines.json` keys match the menu and cars.
- `node drive/test.mjs` → `ok`; `node drive/tools/sweep.mjs` → clean (see header).

## Nits (at most three)

- The rental kart is on the car screen for everyone (`?car=rental` works, `main.js:1387` cycles it),
  while the README's car table lists nine cars — doc or behaviour, pick one.
- The daily challenge is keyed to the local date (`js/cabinet.js:5`), while the README says the
  challenge is "the same for everyone on that date" — players in different zones get different
  challenges around midnight.
- `placeCar` (`js/physics.js:48`) does not reset `struck`, so one phantom spark burst can be drawn
  after a reset/race start (`js/fx.js:258-267` clears it only above 4 m/s).

## What Yann should try first

1. Race → Start = "Qualifying" → drive the lap → press a key on the timesheet: the race never starts
   (finding 1).
2. Title → Career → "Start over" twice → the Race button is dead (finding 2).
3. Any 10-lap race: watch a rival after its stop lap — it pits again every lap (finding 4).
4. Finish a career race and wait a few seconds on the result screen, then reload — progress may be
   gone (finding 3).
