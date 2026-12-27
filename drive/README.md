# DORD Drive

A small browser driving game, built for fun: laps of a street circuit round the Auckland Domain,
through Rouen, Paris or San Francisco, or of a banked tri-oval, against your own ghost or in a race. It
goes to drive.dord.racing from its own Worker and shares nothing with the calendar site's build.

## Run it
Once:

```
npm ci
```

Then the game, on http://localhost:8787 (`?track=domain`, `rouen2`, `paris`, `sanfrancisco` or `oval`
picks a track; the first Auckland and Rouen laps are off the menu but still open with `?track=auckland`
and `rouen`):

```
npx wrangler dev --config drive/wrangler.toml
```

And after any change to the tracks or the physics:

```
node drive/test.mjs
```

No build step: plain ES modules, with three.js 0.188.0 from jsDelivr (the import map in
`public/index.html`). A push to `main` that touches `drive/` deploys it.

## Files, in `public/`
| File | What it holds |
|---|---|
| `js/track.js` | A track is a closed list of points a couple of metres apart. `makeOval()` and `makeStreetTrack()` build them; the kerb shape is `KERB` |
| `js/physics.js` | The car: hills, crests, banking, kerbs on springs. The `CAR` numbers at the top decide how it feels |
| `js/world.js` | Road, 3D kerbs, barriers, catch fence, boards, braking markers, run-offs, bridges, tunnels, the drawn racing line, gantry, sky |
| `js/line.js` | The racing line, its speeds and braking points, and the speeds a few metres either side of it, worked out from any track |
| `js/pilot.js` | A driver that follows a line: the rivals, and the test's |
| `js/race.js`, `js/raceday.js` | A race (the grid, the rivals, contact, order and gaps), and how it looks (their cars, the lights, the result) |
| `js/timing.js`, `js/dash.js` | Sectors, their colours and the gap to the ghost, and the strip that shows them |
| `js/overview.js` | The circuit from the air before you start: three sectors lit, corners numbered |
| `js/ghost.js` | Recording a lap and replaying it for the ghost car |
| `js/city.js`, `js/tower.js` | What stands around: a city's ground, water, hills, buildings and landmarks (Sky Tower and Rangitoto, Rouen's cathedral), or the oval's grandstands, infield and floodlights. `tower.js` comes from durandet.studio |
| `js/domain.js` | The Domain lap's own scenery: the museum, the cenotaph, Grafton Bridge's arch and the trees |
| `js/paris.js` | The Paris lap's landmarks: the Arc, the Eiffel Tower, the Obelisk, the palaces, the two bridges' statues, the grandstands |
| `js/sanfrancisco.js` | The San Francisco lap's landmarks: both bridges, Alcatraz, the towers, the crooked bricks and flower beds, cable cars, lanterns, piers and palms |
| `js/car.js` | The formula car, with its own shader, the cockpit's turning wheel and the see-through ghost |
| `js/effects.js` | Grain, vignette and the blur that comes in at the edges with speed (none of the moving parts with reduced motion) |
| `js/sponsors.js`, `js/logo.js`, `js/drndt.js`, `js/vantage.js` | DORD, DRNDT Studio and Vantage: their logos and colours, on the barriers and the cars |
| `js/input.js` | Keys and touch buttons |
| `js/telemetry.js` | Recording laps in the private playable copy, and `replay()` to drive one again |
| `js/main.js` | The loop, the menu and modes (menu, intro, drive, race, result), the chase, TV and cockpit cameras, the HUD |
| `js/tracks.js`, `data/outlines.json` | The tracks on the menu (add one here), and each one's shape for its card, **generated** by `tools/outlines.mjs` |
| `js/theme.js`, `style.css` | 3D colours, HUD colours (DORD's white and blue, dark and light) |
| `data/auckland.json`, `data/domain.json`, `data/rouen.json`, `data/rouen2.json`, `data/paris.json`, `data/sanfrancisco.json` | Each lap's line, hills and buildings. **Generated** by `tools/build-*.py`, never by hand |

## Keep
- Keys are read by position (`KeyW`, not "w"), so ZQSD works on AZERTY by itself.
- Every change works in both themes and on a phone.
- `track.js`, `physics.js`, `line.js`, `ghost.js`, `telemetry.js`, `pilot.js`, `race.js` and
  `timing.js` stay free of three.js, so the test runs in Node.
- When the physics or a track changes, raise `BUILD` in `telemetry.js`: a stored lap only replays
  with the code it was driven on.
- Nothing in the road may shake the view: heights stay smooth (the test looks for steps), the
  chase camera follows slopes late and only a real hit jolts it.
- When a track's layout changes, raise its `rev` in `main.js`, so old best times and ghosts go.
- For OpenStreetMap data, keep a visible "© OpenStreetMap contributors" credit. Auckland also
  needs "LINZ data, CC BY 4.0", Rouen names its height tiles and San Francisco the U.S.
  Geological Survey (all are `credit` in the JSON).
- `window.drive` (`stop`, `tick`, `restart`, `load`, `camera`, `ghosts` and so on) lets a browser
  test draw one frame at a time.

## The oval
American style, made up: a 4 km tri-oval banked 31° in the turns, 18° through the dogleg where
the lap starts and 3° on the straights, with no kerbs. A flat lap takes about 48 s. Inside the
double yellow line is a flat apron (`apron` on the track): it has no banking, it slows you like a
run-off, and the rivals stay off it. The oval also takes away some steering at speed (`lock`), so
that holding a key drifts down the track no faster than it did on the first, smaller oval. All of
it is in `makeOval()`.

## Sectors and racing
Each lap is timed in three sectors of five parts: purple is your quickest ever there, green beats
your best lap, yellow doesn't. The gap is to the lap the ghost drives. A race is 3 laps (or what you choose) against
eight rivals (FAB, OPU, SON, HAI, AST, SOL, TER, LUN) who aim between 0.993 and 1.012 of your best
lap, or of the racing line's time when you have none. `race.js` finds each one's pace by driving
the track once at start-up (`calibrate`). They hold their grid sides for four seconds, then
slipstream, pass by moving off the racing line, make one defensive move and now and then brake
late or spin. A car spins after a hard hit on a wall or from another car (`SPIN` in `physics.js`).
To keep the race together, a rival cut adrift from the front gets a little more pace and a tow
on the straights; one well ahead of you eases only after a 4 s gap, by at most 0.3%.
Laps driven in a race don't count as records.

## Laps
The private playable copy keeps every lap in its page's database, collection `laps`: the car as
it started, each change of the keys by physics step, where it was ten times a second, wall hits,
resets and frame times. To study one, read the collection into a file and put it through
`replay(lap, track, seen)`. The public site has no database and records nothing.

## Auckland
To rebuild it after changing `tracks/auckland.geojson` (needs a checkout of
`YannDurandet/yann-durandet-portfolio` for the buildings), once:

```
python -m pip install numpy scipy shapely rasterio pyproj
```

then:

```
python drive/tools/build-auckland.py PATH/TO/yann-durandet-portfolio
```

Guesses in it, to fix if they drive wrong: road widths come from the gap between buildings, not
from kerb lines; the line shifts a few metres on Wellesley Street East to clear a trench and a
building. Three things are decided by hand at the top of the script: the lap takes the Lower
Hobson flyover (`REROUTE`, `RIDE_BRIDGES`), and the corner from Karangahape Road into Symonds
Street has a run-off (`RUNOFFS`).

## Domain
The second Auckland lap: Beach Road, Stanley Street, up Lower Domain Drive, round the War
Memorial Museum, Football and Carlton Gore Roads, over Grafton Bridge and down Anzac Avenue. To
rebuild it after changing `tracks/domain.geojson`, with the same setup as Auckland:

```
python drive/tools/build-domain.py PATH/TO/yann-durandet-portfolio
```

It borrows the line, hills and buildings from `build-auckland.py`. Made up or chosen by hand:
200 m of road behind the museum are lawn in real life (`LINKS`); the lap is far wider than the
park's real roads, and only a building narrows it; the museum, the cenotaph and the bridge arch
are simple shapes, not survey drawings; trees stand and reach as high as the LiDAR says, but all
have the same shape; one park shed is left out to keep a braking zone open (`NOT_THERE`).
After laps showed where it squeezed, the park climb and Anzac Avenue were widened further
(`WIDER`), the two slowest hairpins on the climb opened up (`OPENED`), the line moved off two
facades (`SHIFTED`) and one Anzac Avenue building set back 2 m (`SET_BACK`).

## Rouen
To rebuild it after changing `tracks/rouen.geojson` (about 60 MB of downloads, then a minute),
once:

```
python -m pip install numpy scipy shapely rasterio pyproj pillow
```

then:

```
python drive/tools/build-rouen.py
```

It borrows the line matching and road building from `build-auckland.py`. Guesses in it: the
tunnel is 5.6 m under the street with ramps no steeper than 8.5%, the two bridges stand 10 m
above the Seine, building heights come from OpenStreetMap or else from the kind of building,
and which old-town houses are half-timbered is a pick, not a survey. The height data is EU-DEM, a 30 m
surface model, so hills are about right and small bumps are not there.

## Rouen, the second lap
`?track=rouen2`, made because the first lap did not feel like the real streets. From Cours
Clemenceau round Place Carnot, over Pont Corneille, along the north quays, up Rue Jeanne d'Arc,
Rue Jean Lecanuet and Boulevard des Belges, back over Pont Guillaume-le-Conquérant and round
Place Joffre. No tunnel: the real one only runs south. To rebuild it after changing
`tracks/rouen2.geojson` (straights, corner radii, roundabouts, widths, start and run-offs), with
the same setup as Rouen:

```
python drive/tools/build-rouen2.py
```

Chosen by hand: each roundabout is tidied into a right turn in, a circle and a right turn out;
the widths ignore parking, bus lanes and central reserves, and the narrowest parts are Jeanne
d'Arc and Lecanuet (about 15 m), where the facades set them.

## Paris
`?track=paris`, the third city, 7.2 km. From the Champs-Élysées round the Arc de Triomphe, down
Avenue Kléber, round the Trocadéro, down through its gardens, over the Pont d'Iéna to the foot of
the Eiffel Tower, along the quays, over the Pont Alexandre III, along Cours la Reine, round the
Obelisk and back up through the Rond-Point. To rebuild it after changing `tracks/paris.geojson`
(straights, corner radii, roundabouts, widths, road heights, start and run-offs), with the same
setup as Rouen:

```
python drive/tools/build-paris.py
```

Chosen by hand: the road heights, read off the radar tiles and smoothed; widths that use the
whole street and ignore central reserves; the Rond-Point as a chicane, its fountains set out to
the edge of it; the grandstands on the start straight, which are made up. The landmarks in
`js/paris.js` are simple shapes, not survey drawings, and the mansard roofs go on any building of
a Paris sort of height. The last 90 m of Cours la Reine are one-way the other way in real life.

## San Francisco
`?track=sanfrancisco`, 7.9 km. North up the Embarcadero under the palms, west along Jefferson
Street past the wharf, up Hyde Street over Russian Hill, down the crooked block of Lombard Street,
Columbus Avenue to the Transamerica Pyramid, up Washington Street through Chinatown to Nob Hill,
and down California Street to Market Street and the Ferry Building. Two hills of 88 m. To rebuild
it after changing `tracks/sanfrancisco.geojson` (straights, corner radii, widths, start and the
crooked stretch), about 90 MB of downloads the first time, with the same setup as Rouen:

```
python drive/tools/build-sanfrancisco.py
```

Chosen by hand: it takes one-way streets either way; the crooked block is far wider and gentler
than the real eight hairpins, which the car could not take; no street is steeper than 21% (the
real ones reach 25% and more) and the summit on Russian Hill sits some 8 m low; the pastel
colours are a pick, not a survey; the Golden Gate is nearer and smaller than in life, so that it
stays in sight; the Bay Bridge's towers are placed by its published spans from the first one.
The landmarks in `js/sanfrancisco.js` are simple shapes, not survey drawings. Mistral built a
first, different lap through the Presidio on 2026-12-27; it is in the history.

## Handoff (2026-12-27): where to pick up
Branch `claude/project-thread-r8847t`, pull request 74, not merged. Merging deploys
drive.dord.racing, so it waits for Yann and a review by a fresh session (`REVIEW.md`).

Yann's race list, in the order it was given:

| # | Asked | State |
|---|---|---|
| 1 | Lap timer keeps running after the chequered flag | **Done**: it stops on your race time |
| 2 | Choose your grid slot, or random | **Done**: "Start" on the menu (On pace, Random, P1 to P9), kept between visits |
| 3 | Cars in DRNDT livery | **Done**: FAB and OPU (`LIVERIES` in `raceday.js`) |
| 4 | Vantage sponsors on walls and cars | **Done**: SON and HAI run Vantage, every rear wing carries its plate, and it has barrier runs |
| 5 | Sponsors fill the full height of the barriers, one sponsor for a few hundred metres, then the next | **Done**: `RUN` and `UNIT` in `world.js` |
| 6 | Better rivals (24 s behind over 3 laps was too much; then P9 to P1 in a quarter oval) | **Done in simulation, not yet driven by Yann.** A first race uses the racing line's lap time, rivals can race after 4 s (was 7), and leader easing is capped at 0.3% (was 1.2%). The flat-out P9 oval regression is P3 at a quarter lap; off-line braking and adrift catch-up remain |
| 7 | Arcade collisions that can spin you | **Written, not yet driven by Yann.** `SPIN` in `physics.js`, `twist()` and `bump()` in `race.js`: your own mistakes spin at 7 m/s of closing speed, a rival running into your back needs 13 |
| 8 | Choose the number of laps | **Done**: "Laps" on the menu, 1 to 20 |
| 9 | Longer, NASCAR-style oval | **Done** |
| 10 | Rivals named FAB, OPU, SON, HAI, AST, SOL, TER, LUN | **Done** |
| 11 | Front wheels show less lock at speed | **Done in Chrome, not yet driven by Yann.** `setSteer()` in `car.js` shows full lock at rest, half at 72 km/h and about a fifth at 300 km/h; physics untouched |
| 12 | A San Francisco lap | **Rebuilt from Mistral's, not yet driven by Yann.** See "San Francisco" above. In simulation a careful lap is 2:26 with no wall hits and the rivals race it; checked in Chromium in both themes, on a phone-sized screen and in a race |

Before merging: check the Cloudflare DNS for a `drive` record, because the deploy would
overwrite it without asking (the pull request says so too).

After the list: a second review of the final code. Only if Yann asks: engine sound, gamepad.

The private playable copy on claude.ai can only be updated from Claude. Test on
`npx wrangler dev` (above).
