# Session 6: three new cars

Notes for session 1 (queue box M). Branch `mistral-cars`, one commit per car.

## What was added

Three cars in `js/cars.js`, each driving clearly differently from the nine existing ones. No
existing car was changed, and `BUILD` in `js/telemetry.js` was **not** raised: the existing cars'
numbers are untouched, so old laps, records and ghosts still replay. `data/medals.json` was
regenerated with `node drive/tools/medals.mjs` after each car.

| Car | Key | Shape | Drives |
|---|---|---|---|
| Drift | `drift` | new `drift` design in `js/closed.js` (low wide coupe, ducktail, quad exhausts) | `rotate: 1.3` plus a handbrake and `spinSide: 20`: full lock or Space steps the tail out and **holds** the slide instead of spinning |
| Thirties | `prewar` | new kit `js/prewar.js` (long narrow bonnet, tall upright radiator, spoked skinny wheels, side exhaust, goggled driver, no roll hoop) | 1930s Grand Prix car: `mu: 1.16` on skinny tyres, drum brakes (`brake: 14`), no wings; `line: { grip: 0.85, braking: 0.75 }` so the pilot and rivals keep more in hand |
| Buggy | `buggy` | new kit `js/buggy.js` (floor pan, roll cage, knobbly tyres, exposed rear engine) | off-road: `loose: 0.08` and `runoffDrag: 0.6`, so grass, gravel and run-offs barely slow it |

`js/car.js` dispatches `prewar` and `buggy` to their kits; `drift` goes through `closedKit` like the
other closed cars. Everything else picks the cars up from `CARS` on its own: the car screen and
`?car=`, the garage/paint, the racing line (`racingLine(track, { cls })`), rivals (they drive your
car), engine sound, the medals page and daily challenge, `tools/medals.mjs` and
`tools/sweep.mjs`. The career stages were left alone — the new cars are not in them.

## Tests

`node drive/test.mjs` ends `ok` with each car committed. Each car has its own test next to the
handbrake one: the Drift car holds a 31° slide at full lock with the handbrake and no spin (the
formula car does not slide); the Thirties car needs 66 m to stop from 50 to 20 m/s against the
formula's 33 m and turns 30 m wide against 24 m; the buggy loses 3.6 m/s on a gravel trap in half
a second against the formula's 6.1 m/s.

## For Yann to check in a browser (not checked here)

- The look of the three new shapes from the driving seat and in the garage's turntable, in both
  themes, with a paint on: the kits are original code shapes, only syntax-checked in Node.
- 60 fps with a 40-car grid of the new cars.
- The engine sounds of the three new `engine` specs.
- `node drive/tools/sweep.mjs` was run for each new car over every menu track, dry and wet:
  no car failed to finish, went not-a-number, or was put back on the road.
