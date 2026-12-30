# Bug hunt (queue box 6)

`node drive/tools/sweep.mjs` runs every track on the menu × every car × dry and wet: a simulated
one-lap race with nine cars, seeded, so the same run gives the same report. It prints one line per
combination — cars that never finished, cars put back on the road, wall hits, spins, any `NaN` —
and a summary. Narrow it with `node drive/tools/sweep.mjs wellington truck wet`.

## Found (run of 2026-12-29, 200 combinations)

No hard failures anywhere: **every car finished every combination, no `NaN` or error, and no car
was ever put back on the road** (checked each step: positions finite, no jump bigger than a step).
Across all 200: 283 wall-hit events, 80 spins — about 1.4 hits and 0.4 spins per nine-car lap.

Also checked beyond the sweep: one-lap races with 40 cars on the three worst tracks
(wellington, paris, london, dry and wet) — 0 unfinished, 0 put back, 2-9 wall hits each.

## Fixed

Nothing — there was no bug to fix. The sweep came back clean, and per the job nothing was
retuned to make the numbers look nicer.

## Left for Yann (numbers from the sweep, not changed)

- **Wellington is the wall-hit track** (62 hits, 16 spins over its 20 combinations), worst at
  **s ≈ 1300 m**: a hairpin (about 17 m radius) where the road narrows to 5.9 m, the walls stand
  at the edge (no run-off) and it climbs at 2-7%. Cars brake late there and pile up; the worst
  single combination was wellington/prototype dry, 12 hits and 4 spins, all in s 1214-1524.
- **The truck scrapes on city streets**: london/truck wet 18 hits 6 spins, wellington and
  sanfrancisco truck wet 13 each, paris truck 10-11, tokyo truck 11. The truck is wide
  (radius 1.25, 3 m apart) and slow to steer on 13 m roads with walls close. Most hits are
  scrapes (2-6 m/s into the barrier), not crashes.
- Paris is next worst after wellington (46 hits over 20 combinations), spread out, no single spot.
- Wet makes little difference to finishing (nobody failed in the wet), and wet lap times are
  within 0.85-1.3× dry everywhere.

## Only a person driving can check

- Night and rain: the look, headlight aim, spray, reflections.
- The podium ceremony and the result scroll.
- The garage and painting a car; liveries on the rivals.
- Drawn tracks: the new "Kart track" choice, setting the lap length, tracing a map down to 50 m.
- Qualifying by hand: the timesheet, any key/tap/gamepad starting the lights, skipping from the
  pause menu.
- Pit stops by hand: the X key and the Box button, pulling to the side of the start straight,
  being unhittable while stopped, rivals stopping on their own laps.
- 40 cars on a real computer: open the game with `?fps` in the address and watch the readout.
  Draw calls per frame were **not** measured in this session (no browser was opened); the race
  code itself was measured in Node (see the Handoff in README.md).
- Two players split-screen, the rewind, the daily challenge, gamepad in the menus.
