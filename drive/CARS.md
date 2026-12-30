# Session 6: new cars

Notes for session 1 (queue box M). Branch `mistral-cars`, one commit per car.

## What was added

Four cars in `js/cars.js`, each driving clearly differently from the nine existing ones. No
existing car was changed, and `BUILD` in `js/telemetry.js` was **not** raised: the existing cars'
numbers are untouched, so old laps, records and ghosts still replay. `data/medals.json` was
regenerated with `node drive/tools/medals.mjs` after each car.

| Car | Key | Shape | Drives |
|---|---|---|---|
| Drift | `drift` | new `drift` design in `js/closed.js` (low wide coupe, ducktail, quad exhausts) | `rotate: 1.3` plus a handbrake and `spinSide: 20`: full lock or Space steps the tail out and **holds** the slide instead of spinning |
| Thirties | `prewar` | new kit `js/prewar.js` (long narrow bonnet, tall upright radiator, spoked skinny wheels, side exhaust, goggled driver, no roll hoop) | 1930s Grand Prix car: `mu: 1.16` on skinny tyres, drum brakes (`brake: 14`), no wings; `line: { grip: 0.85, braking: 0.75 }` so the pilot and rivals keep more in hand |
| Buggy | `buggy` | new kit `js/buggy.js` (floor pan, roll cage, knobbly tyres, exposed rear engine) | off-road: `loose: 0.08` and `runoffDrag: 0.6`, so grass, gravel and run-offs barely slow it |
| Junior | `junior` | new kit `js/junior.js` (smaller single-seater: rounded nose, single-element front and rear wings, aeroscreen instead of a halo — clearly not the formula at a glance) | F3-like: `mu: 1.34` + `downforce: 0.001` turns tighter than the GT (53.5 m against 57.1 m at full lock), but `top: 66` m/s and modest power make it slower than the formula on every menu track, dry and wet (checked in the test from medals.json) |

The junior car is built for a later multi-class job: it races fine in a field of its own (rivals
drive your car, as always — `js/race.js` was not touched and no multi-class was added).

`js/car.js` dispatches `prewar`, `buggy` and `junior` to their kits; `drift` goes through
`closedKit` like the other closed cars. Everything else picks the cars up from `CARS` on its own:
the car screen and `?car=`, the garage/paint, the racing line (`racingLine(track, { cls })`),
rivals (they drive your car), engine sound, the medals page and daily challenge,
`tools/medals.mjs` and `tools/sweep.mjs`. The career stages were left alone — the new cars are not
in them.

## Tests

`node drive/test.mjs` ends `ok` with each car committed. Each car has its own test next to the
handbrake one: the Drift car holds a 31° slide at full lock with the handbrake and no spin (the
formula car does not slide); the Thirties car needs 66 m to stop from 50 to 20 m/s against the
formula's 33 m and turns 30 m wide against 24 m; the buggy loses 3.6 m/s on a gravel trap in half
a second against the formula's 6.1 m/s; the junior car turns 53.5 m against the GT's 57.1 m at
full lock (but wider than the formula's 52.4 m), tops out below the formula, and laps the Domain
slower — plus a medals.json check that it is slower than the formula on every menu track, dry and
wet.

## Sound (also session 6)

`js/sound.js` still makes everything in code — no audio files, no libraries — and the mute toggle,
master gain and the anti-clip compressor on the master bus are unchanged, so 40 cars cannot clip.
Only the three nearest rivals get a voice, as before. What changed:

- Every car's engine spec in `js/cars.js` now carries its voice: `tone`/`rough`/`lope`/`sub` as
  before, plus `bright` (high sheen — formula, prototype, bike, junior), `metal` (inharmonic
  clatter — Thirties full, Classic half) and `twoStroke` (kart and rental kart fire every rev).
  Driving numbers untouched. `engineLoop` builds the loop per car; `setEngine` rebuilds on a car
  change as before.
- A rev **limiter**: at the top of the revs the ignition chops about 26 times a second and the
  note sags — audible on every car at its top speed, and on the truck at its 160 km/h governor.
- **Tyre squeal** grows with slip and speed and its note climbs as the slide grows.
- **Wind** a touch louder at speed.
- **Rivals**: the nearest three are louder up close and bend further in pitch as they pass
  (wider Doppler range, panned left/right as before).

`node drive/test.mjs` has a voice block: every car's loop builds, is finite and normalised to 0.9
(never clipping), `revs` runs idle→max, the limiter only cuts at the top, two-strokes fire exactly
twice as often, and the screamers/clatterers are present.

### What to listen for (only Yann can hear it)

- Formula and bike **scream** (bright sheen, high whistle); GT **growls** (low tone, sub);
  stock burbles (cross-plane lope); truck **rumbles** at 130 Hz firing with its horn on H.
- Karts **buzz** like two-strokes at idle and at full chat.
- The Thirties car is rough and mechanical — clattering inharmonic partials, low revs.
- Gear shifts cut with a burst; lifting off pops (turbo cars sigh and bang); the limiter
  chatters at top speed on every car.
- Squeal when sliding (drift car, rain), wind rising with speed, rivals getting louder and
  bending in pitch as they pass on either side — with a 40-car grid it must still hold 60 fps
  and stay clean.

## For Yann to check in a browser (not checked here)

- The look of the three new shapes from the driving seat and in the garage's turntable, in both
  themes, with a paint on: the kits are original code shapes, only syntax-checked in Node.
- 60 fps with a 40-car grid of the new cars.
- The engine sounds of the three new `engine` specs.
- `node drive/tools/sweep.mjs` was run for each new car over every menu track, dry and wet:
  no car failed to finish, went not-a-number, or was put back on the road.
- The junior car in a 9-car race against itself is covered by that sweep; a mixed formula/junior
  field is the later multi-class job, not this one.
