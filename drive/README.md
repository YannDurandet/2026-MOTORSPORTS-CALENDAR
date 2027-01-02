# DORD Drive

A small browser driving game, built for fun: laps of a street circuit round the Auckland Domain,
through Rouen, Paris, Lisbon, Wellington or London, through Tokyo at night, round DORD Ring in the
hills, of three ovals or of the kart track at Sotteville-sous-le-Val, against your own ghost or in a race, dry or in the rain. It goes to
drive.dord.racing from its own Worker and shares nothing with the calendar site's build.

## Run it
Once:

```
npm ci
```

Then the game, on http://localhost:8787 (`?track=domain`, `rouen2`, `paris`, `lisbon`, `tokyo`, `wellington`, `london`, `ring`, `oval`, `oval2`, `oval3`, `sotteville`, `lonato`, `lemans`, `mariembourg`, `hamptondowns`, `trackhouse`, `orlando` or `newcastle` picks a track,
`?car=` a car and `?weather=wet` the rain; the first Auckland and Rouen laps and San Francisco are off the menu but still open with `?track=auckland`, `rouen` and `sanfrancisco`):

```
npx wrangler dev --config drive/wrangler.toml
```

And after any change to the tracks, the cars or the physics, the medal times again, then the test:

```
node drive/tools/medals.mjs
```

After rebuilding a city's map, take the landmark pieces out of the road with
`node drive/tools/clear-road.mjs` (`drive/checks/road-clear.mjs` says when it was forgotten).

```
node drive/test.mjs
```

No build step: plain ES modules, with three.js 0.188.0 from jsDelivr (the import map in
`public/index.html`). A push to `main` that touches `drive/` deploys it.

## The menu
A screen at a time, as a game has it (`js/menu.js`). The title offers Time trial, Race, Season, Career, 2
players, Medals and Settings, and what you pick decides the screens after it:

| Picked | Then |
|---|---|
| Time trial, Race, 2 players | Car, track, setup |
| Season, not started | Car, setup — tick which of the car's tracks are in (all of them by default) |
| Season, under way | The standings, with Race and Start over |
| Career | The stages, with Race and Start over |

The career (`js/career.js`) goes up in four stages, each a championship of its own on the season's
points: karts on Sotteville, Lonato (in the rain) and Le Mans, karts on Mariembourg and
Hampton Downs (10 laps each), GT on the oval, DORD Ring and London, and a
formula car on the city tracks. Finish a stage in the top three to open the next; the rivals get harder each
stage. Qualifying works as in a season, progress is kept between visits, and "Start over" asks
first. Single races and seasons are as they were.

The car comes first because it decides the rest (`fits` in `js/tracks.js`): karts race on the kart
tracks and nothing else does, in the track list, a season's ticks, the medals, your own drawn track
and what is remembered from last time. Each of the two kinds remembers its last track and car. The
Classes row only shows for a car that has a partner. A link can still ask for any pair
(`?car=kart&track=paris`).

The track screen shows the lap from the air, with the car's tracks and "Draw your own" along the foot.
The car screen has the car in the middle and Paint. Setup has only the rows that mode needs
(weather, ghost, laps, rivals, cars, start) and one big button. Settings holds sound, theme, camera,
racing line and co-driver.

The keys, a gamepad and a mouse all work it: ← → pick a track, a car or a row's value, ↑ ↓ move
between rows, Enter (A) goes on, Esc (B) goes back. A press on the tile already picked goes on
too. Coming back from a drive lands on setup (a season on its standings), one press from going
again.

## Files, in `public/`
| File | What it holds |
|---|---|
| `js/menu.js` | The start menu: which screens follow which mode, the trail, the rows of choices and the keys on them |
| `js/track.js` | A track is a closed list of points a couple of metres apart. `makeOval()`, `makeSpeedway()` (the other two ovals) and `makeStreetTrack()` build them, and `buildTrack()` picks; the kerb shape is `KERB`; a `pitlane` in the data puts a walled lane beyond the barrier, with entry/exit gaps |
| `js/physics.js` | The car: hills, crests, banking, kerbs on springs, walls and spins |
| `js/cars.js` | The cars to pick from: the numbers that decide how each drives, its gears, engine sound and camera seats |
| `js/truck.js` | The truck: cab, chassis, tanks and twin rear tyres |
| `js/bike.js` | The motorbike and its rider |
| `js/governor.js` | Draws fewer pixels on a machine that can't keep its frame rate, and more again once it can |
| `js/night.js` | Night: the street lamps, the light they throw, and headlights |
| `js/podium.js` | The podium after a race: its steps, the confetti and the camera |
| `js/edges.js` | Lines beside the road (white line, kerb, barrier) through bends tighter than they are far out: they stop where they would cross themselves, and posts, names and kerb stripes are spaced along them rather than along the middle of the road |
| `js/world.js` | Road, 3D kerbs, barriers, catch fence, boards, braking markers, run-offs, bridges, tunnels, the drawn racing line (its colours are repainted into the mesh's own colour buffer each frame — three's `Float32BufferAttribute` copies the array it is given), the pit lane's surface and lines, gantry, sky |
| `js/line.js` | The racing line, its speeds and braking points, and the speeds a few metres either side of it, worked out from any track |
| `js/pilot.js` | A driver that follows a line: the rivals, and the test's |
| `js/race.js`, `js/raceday.js` | A race (the grid, the rivals with their characters and grudges, contact, order and gaps, the side-of-the-road pit stop), and how it looks (their cars, the lights, the result) |
| `js/timing.js`, `js/dash.js` | Sectors, their colours and the gap to the ghost, and the dash that shows them |
| `js/drift.js` | Drift points: what counts as a slide, how chains grow and what loses them |
| `js/rewind.js` | The last 20 s of your driving on your own, to go back over |
| `js/medals.js`, `data/medals.json` | Lap medals: gold, silver and bronze are 1 %, 4 % and 10 % off the pilot's best lap, per track, car and weather. The JSON is **generated** by `tools/medals.mjs` |
| `js/season.js` | A season: every track on the menu, a race each, points by grid size (5 places of 9 up to 15 of 40, a win worth 10 to 25; twenty cars have Formula 1's), kept between visits |
| `js/career.js` | The karting career: its stages and their rounds, scored on `season.js`'s points, kept between visits |
| `js/overview.js` | The circuit from the air before you start: three sectors lit, corners numbered |
| `js/minimap.js`, `js/outline.js` | The map (bottom right with keys, top centre on a phone: you, rivals, ghost), the whole lap or the road round you, and a track's shape from above that it shares with the menu cards |
| `js/ghost.js` | Recording a lap and replaying it for the ghost car |
| `js/cabinet.js` | The medal page (every track against every car) and the day's challenge: one track, car and weather a day, the same for everyone on that date |
| `js/resume.js` | Keeps the drive or race over a reload: the viewer of the shared private copy reloads the page when a new version arrives, and `main.js` puts you back, paused, through `window.claude.hot` |
| `js/pacelap.js` | The pilot's lap: what the medal times are measured on, and what the medal ghost drives |
| `js/replay.js`, `js/replayer.js` | The replay: every car taped thirty times a second, the cameras at the side of the track (found from the track and its trees), and the panel that works it |
| `js/photo.js` | Photo mode: the camera you walk round the car, the frame shapes, and the saved picture with its caption |
| `js/city.js`, `js/tower.js` | What stands around: a city's ground, water, hills, buildings and landmarks (Sky Tower and Rangitoto, Rouen's cathedral), or the oval's grandstands, infield and floodlights. `tower.js` comes from durandet.studio |
| `js/domain.js` | The Domain lap's own scenery: the museum, the cenotaph, Grafton Bridge's arch and the trees |
| `js/paris.js` | The Paris lap's landmarks: the Arc, the Eiffel Tower, the Obelisk, the palaces, the two bridges' statues, the grandstands |
| `js/sanfrancisco.js` | The San Francisco lap's landmarks: the Golden Gate Bridge and Alcatraz, and the piers Wellington's lap has too |
| `js/wellington.js` | The Wellington lap's landmarks: the Carter Fountain, yachts, Norfolk pines, the Embassy's sign, the lookout and the Byrd memorial |
| `js/london.js` | The London lap's landmarks: the clock, the Eye, the palace and the Victoria Memorial, Admiralty Arch, Nelson's Column, the IMAX, the river bridges, St Paul's and the Shard |
| `js/ring.js` | What stands round DORD Ring: grandstands, the pits and their tower, the footbridge |
| `js/tokyo.js`, `js/tokyo-palette.js` | The Tokyo lap's night: its lit buildings and signs, the temple gates, Tokyo Tower, the palace gates, the viaducts and train, cherry trees, and the colours it lays over the theme's |
| `js/car.js` | How a car is put together (its shader, wheels, lights, shadow and see-through ghost) and the formula car's bodywork. Past 45 m a rival is one plain shape (`setFar`), which is what keeps a 40-car grid smooth |
| `js/classic.js` | The 1960s car: its cigar body, open engine, driver, wire wheels and suspension |
| `js/kart.js` | The kart: a tube frame, side pods, a number panel, and the driver sitting out in the air |
| `js/closed.js`, `js/shapes.js` | The GT, stock, prototype and rally bodies and insides, and the shapes all cars are lofted from |
| `js/lisbon.js` | The Lisbon lap's landmarks: the arch, the columns, the lift, the trams, the wave pavement, the red bridge |
| `js/effects.js` | Grain, vignette and the blur that comes in at the edges with speed (none of the moving parts with reduced motion) |
| `js/garage.js`, `js/livery.js` | Your own paint: the view that goes round your car, and what a livery is made of |
| `js/sponsors.js`, `js/logo.js`, `js/drndt.js`, `js/vantage.js` | DORD, DRNDT Studio and Vantage: their logos and colours, on the barriers and the cars |
| `js/input.js`, `js/gamepad.js` | Keys and touch buttons; a gamepad (stick, triggers, buttons, rumble on a crash) |
| `js/tilt.js` | Steering by tipping a phone like a wheel: how far is full lock, and the asking for the sensors |
| `js/sound.js` | Sound, all made with the Web Audio API: engine, tyres, kerbs, walls, wind, tunnels, rivals, lights, flag and the truck's horn |
| `js/fx.js` | Tyre smoke, skid marks, sparks (wall scrapes, and the floor touching down flat out) and spray, out of fixed pools |
| `js/rain.js` | The rain itself: streaks in a box that goes about with the camera, moved in the shader |
| `js/telemetry.js` | Recording laps in the private playable copy, on your own and in races (of two players, the first), each with its `mode`, and `replay()` to drive one again. A race lap only replays up to its first `bump` |
| `js/main.js` | The loop, the menu and modes (menu, intro, drive, race, result), the chase, TV and cockpit cameras, the HUD |
| `js/tracks.js`, `data/outlines.json` | The tracks on the menu (add one here), and each one's shape for its card, **generated** by `tools/outlines.mjs` |
| `js/theme.js`, `style.css` | 3D colours, HUD colours (DORD's white and blue, dark and light) |
| `data/auckland.json`, `data/domain.json`, `data/rouen.json`, `data/rouen2.json`, `data/paris.json`, `data/lisbon.json`, `data/sanfrancisco.json`, `data/tokyo.json`, `data/wellington.json`, `data/london.json` | Each lap's line, hills and buildings. **Generated** by `tools/build-*.py`, never by hand |
| `data/ring.json` | DORD Ring, **generated** by `tools/build-ring.mjs` |
| `data/sotteville.json`, `data/lonato.json`, `data/lemans.json`, `data/mariembourg.json`, `data/hamptondowns.json`, `data/trackhouse.json`, `data/orlando.json`, `data/newcastle.json` | The kart tracks on the menu, **generated** by `tools/build-kart.mjs` from their outlines in `tracks/` (`tools/build-sotteville.mjs` still builds just Circuit de l'Europe) |
| `js/draw.js`, `js/editor.js`, `js/curve.js`, `js/circuit.js` | The track you draw: a line into a circuit, the drawing board, the curve you shape the line by, and the ground and trees it shares with the Ring's builder |
| `js/notes.js` | The co-driver: the corners read off the road, what is said of each and when |

## Keep
- Keys are read by position (`KeyW`, not "w"), so ZQSD works on AZERTY by itself.
- Every change works in both themes and on a phone.
- `track.js`, `physics.js`, `cars.js`, `line.js`, `ghost.js`, `telemetry.js`, `pilot.js`,
  `race.js`, `timing.js`, `outline.js`, `medals.js`, `season.js`, `notes.js`, `draw.js`, `circuit.js`
  and `curve.js` stay free of three.js, so the test runs in Node.
- When the physics or a track changes, raise `BUILD` in `telemetry.js`: a stored lap only replays
  with the code it was driven on.
- Nothing in the road may shake the view: heights stay smooth (the test looks for steps), the
  chase camera follows slopes late and only a real hit jolts it.
- When a track's layout changes, raise its `rev` in `js/tracks.js`, so old best times and ghosts go.
- For OpenStreetMap data, keep a visible "© OpenStreetMap contributors" credit. Auckland also
  needs "LINZ data, CC BY 4.0", Rouen names its height tiles and San Francisco the U.S.
  Geological Survey (all are `credit` in the JSON).
- `window.drive` (`stop`, `tick`, `restart`, `load`, `camera`, `ghosts` and so on) lets a browser
  test draw one frame at a time.

## The oval
American style, made up: a 4 km tri-oval banked 31° in the turns, 18° through the dogleg where
the lap starts and 3° on the straights, with no kerbs. A flat lap takes about 48 s. Inside the
double yellow line is a flat apron (`apron` on the track): it has no banking, it slows you like a
run-off, and the rivals stay off it. Beyond the apron's wall is the pit lane (see Pit lanes): entry and
exit gaps in the wall on the inside of the front straight, a 32 m/s limiter, a box per car. The oval also
takes away some steering at speed (`lock`), so that holding a key drifts down the track no faster
than it did on the first, smaller oval. All of it is in `makeOval()`.

## Ovals 02 and 03
For the stock cars, and unlike Oval 01 you brake for both (`makeSpeedway()`). Their scenery is grass
and trees (`look` on the track). `oval2` is a short, flat paperclip after Martinsville: 880 m, two
tight turns banked 12°, down to about 105 km/h in them, a lap in 19.5 s. `oval3` is a triangle after
Pocono: 4 km, three turns banked 14°, 8° and 6°, none like another, a lap in 53 s. They keep all of
the steering at speed (`lock` 1).

## The cars
Pick one on the menu's car screen (or with `?car=gt`). The rivals drive the same car as you, and
best laps and ghosts are kept per car. All are original shapes.

**Parked for now** (2 January 2027): Rally, Classic, Rental kart, Truck, Bike, Drift, Thirties and Buggy
have `parked: true` in `js/cars.js`, which takes them off the car screen, the medals, the day's
challenge and the class pairs. Nothing else is gone: `?car=truck` still opens one, and without the flag
it is back. On the menu: Formula Sr (`formula`), Formula Jr (`junior`), Prototype, GT, Stock and Kart.

| Car | Top | Feel |
|---|---|---|
| Formula Sr | 305 km/h | The original: the most grip and the sharpest |
| Prototype | 335 km/h | An endurance racer: fastest on the straights, calm |
| GT | 255 km/h | Softer, less grip from the air, happy to slide |
| Stock | 300 km/h | Heavy V8: slides, brakes early, drafts hard (the oval's car) |
| Rally | 250 km/h | A four-wheel-drive turbo hatchback: drifts, pops, loses little on grass and gravel; Space (left bumper) is its handbrake |
| Classic | 290 km/h | A 1960s Grand Prix car: no wings, weak brakes, drifts on skinny tyres. The slowest of the full-size cars round most laps |
| Kart | 140 km/h | Tiny and pin-sharp: it turns in a few metres and feels faster than it is. Laps are 35% to 70% longer than the formula's, twice as long on the oval |
| Truck | 160 km/h | A racing truck (`js/truck.js`): five tonnes of shove, slow to turn, long to stop, and an air horn on H (left stick pressed in). Its governor cuts the power at 160 km/h, the limit in the European championship (a hill or a tow can carry it a little past) |
| Bike | 310 km/h | A motorbike (`js/bike.js`): it leans into its corners and the rider hangs off. All go out of a bend, patient going in, with nothing to press it down at speed |

To add one: an entry in `js/cars.js` and its shape (a design in `js/closed.js`, or a kit of its own like
`js/classic.js`). The
formula's numbers are frozen (old laps replay with them); `drive/test.mjs` drives every car.

The truck has numbers of its own too: `limit` (the governor cuts the drive there), `inertia` (walls
and other trucks spin it less) and `apart` (how much room rivals give each other to pass). The bike
and the classic have `line`, the share of their grip and brakes the racing line asks for: without
wings there is none to spare, and rivals on the usual line crash. The bike leans by what its path
asks for (`setLean` in `car.js`), so a ghost, a rival and a replay lean too, and its two onboard
cameras go over with it, the horizon rolling a third as far.

Three numbers in `cars.js` are the rally car's own: `rotate` (full lock asks for more than the tyres
hold, so it drifts, less the further sideways it is), `loose` (how much of what grass and gravel
take from the others it loses) and `handbrake`. Space brakes a car that has no handbrake.

On your own, holding E (or the Rewind button, or pressing the right stick in) takes you back
the way you came, up to 20 s, at twice the speed; let go and drive on (`js/rewind.js`). The car,
the lap clock, the ghost and the replay all go back with you. A lap with some of it rewound is
not counted: no record, ghost, sector times or medal. There is none in a race.

"Paint" on the menu's car screen opens the garage (`js/garage.js`): body and trim colours (or one
of ten ready-made pairs), a number from 0 to 99 and whose name is on the side (DORD, DRNDT Studio or
Vantage). It goes on all the cars and is kept between visits; the ghost and the rivals keep
their own colours. Only what differs from the theme is stored (`js/livery.js`), so an unpainted car
still follows light and dark.

On your own, a slide of more than 11° at speed scores drift points (`js/drift.js`): more the
further sideways and the faster, up to five times as many for a chain that swaps sides or goes on
long. Straight driving banks the chain after a moment; a wall, a spin or the grass loses it. The
best chain is kept per track, car and weather. It is mostly the rally car's handbrake that earns
them; in the rain the formula car finds some too.

"Medals" on the title screen shows every track against every car, and the day's challenge (the dot on the
button says it is still to be driven).

## Sectors and racing
Each lap is timed in three sectors of five parts: purple is your quickest ever there, green beats
your best lap, yellow doesn't. The gap is to the lap the ghost drives: your best, your last, or
("Ghost: bronze", then silver and gold) a car tinted like the next medal you have not won, driving
the pilot's lap in exactly that time. With gold won it is "ace": the pilot's own lap, 1 % quicker.

A race runs for a number of laps (3, or up to 20) or for a time and a lap more ("Length": 5, 10,
15, 20 or 30 minutes, 1 or 24 hours). In a timed race the screen shows the time left; once it is up,
the leader's next time over the line begins the last lap. A season can be run either way; the career keeps its laps.

A race has a grid of 9 cars, or 12, 16, 20, 30 or 40 ("Cars" on the
setup screen, also for a season). A grid of nine is you and eight rivals (FAB, OPU, SON, HAI, AST,
SOL, TER, LUN), who aim between 0.993 and 1.012 of your best lap, or of the racing line's time when
you have none. A bigger one adds up to 31 more, each a little slower than the last, in paints from
`raceday.js`. The running order then shows the first three and the cars round you. `race.js` finds each one's pace by driving
the track once at start-up (`calibrate`). They hold their grid sides for four seconds, then
slipstream and attack: a rival close behind on a straight moves a width over, gets a push like a
tow and brakes a little later, and tucks back in if it isn't alongside by the turn (the figures are
at the top of `race.js`; the truck, on its governor, only goes round slower cars). They leave a car
alongside its road, give you a bit more, are careful behind you, and crawl round a car that has
stopped. They make one defensive move
and now and then brake late or spin. One that is at full lock and still running wide comes off the
power until it is back, and one whose back steps out of a bend in the dry takes off up to two thirds
of its lock (`UNWIND`) before it goes round: a spin at a corner's exit is what used to stop half the
field behind it on the first lap (`drive/checks/start.mjs`). A car spins after a hard hit on a wall or from another car (`SPIN` in
`physics.js`); an attacking rival has to hit you very hard to do it.
A rival's pace shows in the bends; flat out, everyone is flat out, and a slower driver's car has
a touch more drag (`car.air`). "Rivals" on the setup screen (Rookie, Pro, Legend) scales all of it
(`SKILLS`). To keep the race together, a rival cut adrift from the front gets a little more pace
and a tow on the straights; one well ahead of you eases only after a 4 s gap, by at most 0.3%.
Laps driven in a race don't count as records.

A race on your own ends on the podium: the first three on their steps by the start line under
confetti, with a fanfare, and the result beside them (`js/podium.js`; the cars are put there by
`drawPodium` in `main.js`). Two players keep their two views instead.

The driving screen has the lap times top left (with the race tower under them), the map bottom
right, or top centre on a phone (M, or a click: the whole lap or the road round you), the dash bottom centre and one button,
Pause. The dash is revs, gear and speed, with the gap to the ghost and the lap you are on course
for, or in a race the gaps to the cars ahead and behind (green while it goes your way). The tower
gives every car's last three sectors: purple the quickest of the race, green their own quickest,
yellow neither. When the list is longer than the screen the first three stay put and the rest scrolls:
10 s at the top, 10 s on the way, 10 s at the bottom (`towerRoll` in `race.js`), your own row always
in sight.

Esc (Start on a gamepad) or Pause stops a drive or a race: resume, start it again or go to the
menu, with the settings (camera, racing line, ghost, map, sound, theme, reset, from the air,
replay, photo), the keys and the map's credit. So does leaving the tab. A season's race can't be
started again.

On a phone it is played sideways, and it asks you to turn an upright one: the left half of the
screen brakes, the right half goes, and tipping the phone steers (`js/tilt.js`). An iPhone asks for
motion access on the first tap; the private copy is asked for by Claude's viewer too, and Claude's
own apps can't give it. Where nothing says how the phone is held, there are arrows and pedals to
press instead. This has only been tried in an emulated phone, never a real one.

Driving help is on by default there (Settings, "Driving help"): a light hand on the wheel keeps you
on the road (firmer near the edge, never toward the racing line, less the more you steer), and it lifts
and brakes for the bends (`assist` in `js/pilot.js`). Assisted
laps count like any other. Off the road, grass now takes most of the grip from the brakes, the drive
and the tyres, and steering with a pedal down brings the back round (`SOFT` in `js/physics.js`).
`drive/checks/feel.mjs` checks both.

"2 players" is that race with a friend on the same keyboard, the screen split: player 1 above on
W A S D (or Z Q S D) and Space, player 2 below in a yellow car on the arrows, with right Shift or
Enter for Space, / to look back and Backspace to get back on the road. A gamepad drives player 2.
The two take a rival's place on the grid, side by side; the rivals' catch-up follows whichever of
you leads. The result comes when both are home, or 30 s after the first. Hidden on touch screens.

## Your own track
"Draw your own", the last tile on the track screen, opens a drawing board: draw a loop with the mouse or a finger,
choose countryside or city, flat or hills, and drive it (`js/editor.js`, `js/draw.js`). The line
closes by itself; bends tighter than 12 m are opened up (18 m for a line saved before); crossing it
once makes a bridge, the road underneath dipping 2 m and the one over climbing 4.5 m. It starts
near the end of the longest straight. A lap is 700 m to 40 km.

The drawing becomes a curve of points with handles (`js/curve.js`), which is what you then shape:
drag a point or one of its handles (Alt-drag a handle for a sharp corner), click the line to add a
point, Delete to take one out, Ctrl/Cmd+Z or "Undo" to go back. Shift-click or Shift-drag picks
several points to move or delete together. Drag the start line to move it, "Flip" to go round the
other way, "Swap bridge" to change which road goes over. Drag an empty part of the board to
slide it, scroll or pinch to zoom, and "Clear" to draw afresh. "Save" keeps the track under a name
in the browser (`dord-drive.tracks`), with its records; "SVG" downloads the road as a picture.
`drive/checks/editor.mjs` checks what these do to the road.

"Trace a map" (or pasting or dropping a screenshot) puts a picture under the board to draw over: set
how far across it is with − and +. The picture stays in the browser and is not kept. The last track
drawn is kept in the browser, with its own records, medals (the pilot's lap, driven when you pick
it) and rivals. It is not part of a season. A lap recorded on one carries the curve (`drawn.curve`),
or the line of an older one (`drawn.line`): `trace(lay(curve))` or `trace(line)` builds it again.

A long one takes a few seconds to build (about 7 s for 30 km on a small cloud machine), and past
9 km the board leaves the woods and buildings out until you drive it.

## The co-driver
"Co-driver" in Settings (Off, Notes or Voice) calls the corners like a rally co-driver: an arrow,
"Left 3 tightens", how far off, and the one after. 1 is the tightest, 6 nearly flat; "Hairpin" and
"Square" are named; "long", "tightens", "opens", "over crest" are added. The notes are read off
the road itself (`js/notes.js`), so every track has them, drawn ones too. Voice uses the browser's
own speech, is silent with the sound off, and sounds as good as the device's voices.

## Replay
"Replay" (P, or B on a gamepad) in a drive shows your last whole lap and the one in hand; on a
race's result it shows the whole race. The tape holds the last ten minutes. The TV camera cuts
between cameras at the side of the track, now and then to onboard or the helicopter; the other
choices are chase, onboard and helicopter. The cameras are found once per track (`cameraSpots`):
each stands at the barrier, over the fence, where it can see the whole of its stretch without a
building, a rise or a tree in the way. Watching moves the live cars about and puts them back.

"Photo" in the replay (F; F in a drive holds the moment you are at) stops the tape and lets you
walk the camera round the car (`js/photo.js`): drag, pinch or scroll, change the lens, step a
moment either way, and save it as a picture for a post (4:5, square, 9:16 or 16:9, 1440 px on
the short side) with the DORD mark, the circuit and the map credit. The credit stays on: the
streets come from OpenStreetMap. On the public site the browser saves or shares the file; the
private copy uses the artifact's `downloads` capability, which has to stay declared.

## Rain
"Weather" on the setup screen (or `?weather=wet`), for every track and mode. The tyres, the brakes and
the drive are worth 76 % of what they are in the dry and a painted kerb takes more still (`WET`
in `physics.js`); the drawn line and the rivals brake earlier to suit. Wet laps have their own
best times, ghosts, splits and medals, and a season keeps the weather it was started in. You see
spray, a road that mirrors the sky (`slick()` in `world.js`), an overcast version of whatever
palette is on (`rainy()` in `theme.js`) and the light on the back of every car flashing.

"Sunset" beside it (`?weather=sunset`) is the dry at the golden hour: a low sun ahead of the grid,
warm light and lit windows, the same in either theme (`golden()` in `theme.js`). It drives like
the dry and shares its records.

"Night" (`?weather=night`) is the dry after dark, also the same in either theme (`moonlit()` in
`theme.js`): stars, more windows lit, a street lamp every 36 m with its pool of light on the road,
headlights on your car (and the second player's) and tail lamps glowing on every car
(`js/night.js`; Tokyo keeps the lamps it already had). Same grip, same records as the dry.

## Laps
Time trial (and the daily challenge) starts flying: `flyingStart` (physics.js) puts the car a few
seconds' run back from the line already at the speed the racing line carries over it, on the line,
so the first lap counts and is comparable with the later ones — the controls are live from the
start. "Start again" does the same, and qualifying gets the same in place of its standing run-up.
Races still start standing on the grid. The medals' pilot (`pacelap.js`) already lapped from rest
and kept its best, so medals did not change.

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
**Parked on 2 January 2027** (`parked: true` in `js/tracks.js`): the bridge both ways is too long, and a
real loop round the bay is 65 km. Bringing it back into the career means another step in `restoreCareer`.


`?track=sanfrancisco`, 8.3 km. North over the Golden Gate, a squiggle on the Marin headlands, back
south over the other side of the bridge and a squiggle in the Presidio. To rebuild it after changing
`tracks/sanfrancisco.geojson` (straights, corner radii, widths, the start and the two ends of the
bridge), with the same setup as Rouen:

```
python drive/tools/build-sanfrancisco.py
```

Made up: the road is not the streets that are there; the two squiggles stand on banks filled up to
the height of the deck (57 m and over); the deck is wider than the real one (cables 21 m from its
middle) so that the two carriageways fit with a wall between them. Real: the shore, the hills,
the buildings and the woods, and the towers' height and spacing. The bridge and Alcatraz in
`js/sanfrancisco.js` are simple shapes, not survey drawings. The earlier lap round Russian Hill
is in the history.

## Lisbon
`?track=lisbon`, 8.2 km. Down Avenida da Liberdade from the Marquês de Pombal, through Rossio
and Rua Áurea, across Praça do Comércio in front of the arch, out under Alfama to a hairpin at
Santa Apolónia, flat out back along the Tagus towards the 25 de Abril bridge, up Rua do Alecrim
(8.6%), past Camões, São Pedro de Alcântara and Príncipe Real to Rato, and back to the top. To
rebuild it after changing `tracks/lisbon.geojson` (the Paris design file's kinds, plus `tram` and
`south-bank`), with the same setup as Rouen:

```
python drive/tools/build-lisbon.py
```

It borrows from `build-paris.py`. Chosen by hand: the road heights; widths wider than the old
streets, with buildings cut back to the barrier; the river road 2.3 m above the water with the
Tagus right up to it, where the real quays are wider; the far bank; the two river landmarks
(bridge and Cristo Rei) nearer than in life; which fronts are tiled or painted; the trams, the
pines on the castle hill and the grandstands. The landmarks in `js/lisbon.js` are simple shapes,
not survey drawings. Some streets are driven against their real direction.

## Tokyo
`?track=tokyo`, 7.3 km, by night in both themes (violet dusk in the light one). Down Chuo-dori
through Ginza and the Daiichi Keihin, under the Daimon gate, past Zojo-ji and Tokyo Tower, up
Sakurada-dori and back along Harumi-dori by the palace moat. To rebuild it after changing
`tracks/tokyo.geojson`, with the same setup as Rouen:

```
python drive/tools/build-tokyo.py
```

Chosen by hand: the road heights (no radar tiles), the landmarks, which are simple shapes, the
signs, which are made up, and the viaducts, which are approximate. Buildings that reached past
the barriers are cut back to them. The colours are `palette` on the track's entry in `tracks.js`.

## Wellington
`?track=wellington`, 7.6 km, the longest lap in time (about 3 minutes in the formula car). West
along Oriental Parade, down Kent Terrace to the Embassy Theatre, up Majoribanks and Hawker
streets, along Palliser and Alexandra roads over Mount Victoria past the lookout, down through
Hataitai by Grafton and Carlton Gore roads and back to the water. A made-up lap on real streets:
some are driven against their real direction. To rebuild it after changing
`tracks/wellington.geojson` (the start line and widths as points beside the line), with the same
setup as Rouen:

```
python drive/tools/build-wellington.py
```

It borrows from `build-sanfrancisco.py`. Chosen by hand: widths wider than the streets, with
buildings that stood in the way taken out; the road heights eased (steepest 21%); which houses are
painted; the yachts and pines; and the landmarks in `js/wellington.js`, which are simple shapes,
not survey drawings.

## London
`?track=london`, 5.2 km. Down the Mall to the palace, round the Victoria Memorial, Birdcage Walk,
Parliament Square under the Elizabeth Tower, over Westminster Bridge, York Road, round the IMAX,
back over Waterloo Bridge and along the Strand through Admiralty Arch. A made-up lap on real
streets: some are driven against their real direction. To rebuild it after changing
`tracks/london.geojson` (straights that meet at corners, with widths, road heights, the start line
and run-offs as points beside them), with the same setup as Rouen:

```
python drive/tools/build-london.py
```

Chosen by hand: the line through the two roundabouts, the widths, the road heights and the
landmarks in `js/london.js`, which are simple shapes, not survey drawings. The Palace of
Westminster, the Abbey and the towers are OpenStreetMap's own 3D shapes.

## DORD Ring
`?track=ring`, 4.6 km, a made-up permanent circuit in the hills: a figure of eight that goes over
itself on a bridge, with esses, a plunge, a banked bowl, a chicane, gravel traps, grandstands and
pits — the lane itself is in the data (`pitlane`, see Pit lanes) and drawn by `world.js`, the `pits`
landmark is the buildings. Unlike the streets it has grass past the kerbs: less grip and more drag
(`SOFT` in `physics.js`), and more of both in the gravel; the rivals lift rather than run onto it.
The road, the hills and the trees come from `tools/build-ring.mjs` (corners, heights, banking and
run-offs are lists at the top of it), and needs nothing but Node:

```
node drive/tools/build-ring.mjs
```

## Kart tracks
The kart tracks on the menu, in their own group at the end of the track screen (seasons and the day's
challenge draw on the others — `raceMenu()` in `js/tracks.js`): `?track=sotteville`, `lonato`, `lemans`,
`mariembourg`, `hamptondowns`, `trackhouse`, `orlando`, `newcastle`. Each is a real circuit's outline from
OpenStreetMap, kept in `tracks/<id>.geojson` (an `overpass` query for `highway=raceway` /
`leisure=track` / `sport=karting`, saved as a `kind: "lap"` line), built the way the "Kart track" choice
on the drawing board builds a drawing: an 8 m road, small verges, hairpins kept, trees and grandstand
scaled down. To rebuild them all, needs nothing but Node:

```
node drive/tools/build-kart.mjs        # every kart track (tools/build-sotteville.mjs builds just Sotteville)
```

`build-kart.mjs` lists each one (menu id, name, place, outline file, and `reverse` when the way as OSM
draws it runs the other way than the circuit is driven — kart circuits are run clockwise). Where the
mapped way pinches (two stretches closer than the road plus its walls), the eased line is nudged apart a
little at a time, so the loop `trace` checks still passes; the layout is unchanged. The ways as OSM
draws them, and what the venues publish:

| track | OSM way | way round | as drawn | published |
| --- | --- | --- | --- | --- |
| sotteville (Circuit de l'Europe) | 201662702 | 1144 m | clockwise | ~1157 m at 8 m wide, clockwise |
| lonato (South Garda) | 75490872 | 1186 m | clockwise | 1200 m |
| lemans (Circuit Alain Prost) | 190740876 | 1167 m | clockwise | "Pro" layout |
| mariembourg (Karting des Fagnes) | 94517023 | 1355 m | counterclockwise, reversed | 1366 m |
| hamptondowns (go-karts) | 773663880 | 767 m | counterclockwise, reversed | 530 m sprint / 840 m "Le Mans" layouts, both clockwise |
| trackhouse (Trackhouse Motorplex) | 646448325 | 1201 m | clockwise | 0.7 mile ≈ 1126 m |
| orlando (Orlando Kart Center) | 376921904 | 1176 m | counterclockwise, reversed | — |
| newcastle (New Castle, Indiana) | 323567529 | 1615 m | counterclockwise, reversed | — |

A rental kart laps Circuit de l'Europe in about 1:08.

Kart tracks (this one, and "Kart track" drawings — `trace` sets `kart: true` in the data, older
drawings have no flag) look like kart tracks: a wall of painted tyres (red and white rows) rounds
the edge with the sponsor boards (DORD, DRNDT, Vantage only) standing proud of it, low concrete
behind, and no 3 m catch fence or grill; the grandstand and pits that `trace` puts there are already
scaled down and low. Every other track is drawn exactly as before. The road, the lap and the walls
the car hits are unchanged.

## Pit stops (off for now, pit lanes parked)
**Off since 2 January 2027**, tyre wear with them, for you and the rivals: `STOPS` in `race.js` is false.
Make it true and the rest of this section holds again. The tests pass `stops: true` to keep it working.

Pit lanes are cancelled for now, so every track makes the old side-of-the-road stop: a car that boxes
pulls to the side of the start straight, stands there while the crew works, and leaves on fresh tyres. It cannot be hit until it is back up
to 50 m/s with room round it (becoming solid at a standstill on the straight caused pile-ups), and
nobody brakes for it: they keep off its side. `drive/checks/pit-exit.mjs` checks it.
The lane work — `pitlane` in a track's data, the wall with entry/exit gaps, boxes and queueing, on the
oval, DORD Ring and every other track with room — is parked whole on branch `pit-lanes-parked`
(known issue parked with it: on a short kart lane, twelve cars stopping on one lap deadlock), ready to
come back when Yann asks.

## Rivals (personalities and grudges)
The eight named rivals (FAB to LUN) each have a character in `RIVALS` (race.js): clean or dirty, calm
or hot-headed, with a one-line read on them shown as the row's title, and a tag on the grid before
the lights (`clean · hot-headed`, say). Extras stay plain. A dirty rival dives later (`diveOf`) and,
alongside you, leaves just a car's width rather than the usual extra room (the lean) — but nobody
swerves into you once alongside or brakes to block; the road alongside is always left to you. A
hot-headed one simply goes for moves more often (`gustoOf`); their pace (`lap`) stays the same,
but for a good or bad day: up to 1% quicker or slower, drawn anew for every race (`FORM`).
Contact between you and a rival grows a grudge (`grudges` in race.js, kept in `dord-drive.grudges`
through a season or a career; `settle()` at the result fades the ones you did not touch), a rival
with one fights harder, and the tag on the grid says `holds a grudge`.

## Handoff (2027-01-02): where the game is
Everything below this note is history. `main` is live at drive.dord.racing and `drive/QUEUE.md`
is done. Still open: on the oval the Pro rivals are about 10% off the best human race time (the
time goes in traffic and in their pit stop); a few cars still stop on lap one of a 40-car
race at Tokyo (3 a start, from 12; Lisbon under 1, from 13); very narrow spikes drawn in the editor round off (no bend
is tighter than 12 m); pit lanes are parked on branch `drive-pit-lanes`, with a known deadlock.
`checks/job2.mjs`, `job3.mjs` and `job13.mjs` fail on a target each and are not part of
`test.mjs`; `job10` and `job11` need three.js installed.

## Handoff (2026-12-30): queue round 3, job 13, cross-class races — the queue is done
A "Classes" choice on race setup (single class, Prototype + GT, Kart + Rental kart, Formula +
Junior; `MIXES` in `race.js`, stored as `dord-drive.mix`). In a multi-class race the quick half
of the rivals take the quicker class and grid ahead; every rival drives its own class's car
(`createCar(track, 0, 0, entry.cls)` — before, every rival got your car), on its own class's
racing line, at its own class's calibrated pace (`pacings`/`lines` per class, cached in
`raceday.js` per track and class as before). `mind`/`think`/`slip`/`rescue`/the pits follow
`entry.line`, and cars keep their own width apart (`apartOf`). The running order and the result
show each car's class and its place within the class (`entry.classPlace`, set in `step()`)
alongside the overall place. `drive/checks/job13.mjs` races each pair 10 laps with 40 cars:
everyone finishes, the quicker class laps the slower (by 104 s on ring against an 81.5 s GT
lap, 68 s against a 45 s rental lap, 122 s against an 82.8 s junior lap), the quicker class
grids ahead, class places match the finishing order, and wall hits stay near single-class races
(5 against 7, 1 against 1, 7 against 5; spins are the track's own mistake rate, not contact —
20 against a 17-spin single-class baseline on ring). `node drive/test.mjs` ok.

## Handoff (2026-12-30): queue round 3, job 12, Rio (new Santa Teresa-to-the-beach lap) — job 12 done
Rio's lap is now 4027 m: down through Santa Teresa (Dona Mariana), along the Botafogo beach
(Praia de Botafogo) and back up through Polidoro — 18 corners (14 real), longest straight 780 m
(`drive/checks/job12.mjs rio`, `rio-lap.png`). `build-rio.py` now takes the beach street from
the lap (Botafogo, not Copacabana), finds the sea in any direction around the beach road, and
treats the tunnels as optional (the new lap uses none; the `sunk` ground pass is skipped when
nothing is dug). Fillet radii use the real tangent length (`r·tan(dev/2)` fits the adjacent
legs), the Real Grandeza kink is spread into three proper corners, and the road is 11 m
half-width: the sharpest beach-chicane vertex was softened (84° to 53°) because the
full-pace calibrating pilot spun there and made `pacing.b` negative — with it opened up the
pace-1.0 pilot laps 75.5 s against 81.6 s at 0.9 (b = +56), no road widening needed. A fillet
pulls the built line inside a corner towards whatever stands there, so `build-rio.py` now also
drops footprints whose edge comes within w + runoff of the centre line (29 more than the
corridor alone). The race
check now reads 5 wall hits / 2 spins, spread 21.6 s, all 14 car classes lap. `test.mjs`
Rio fixtures moved with the lap (4040 m ±150, the new street names, no tunnels; the beach
landmark check stays). `BUILD` raised to `2026-12-30.14`, rio's `rev` to 3, medals and outlines
re-run. All four cities pass `drive/checks/job12.mjs` and `node drive/test.mjs` ok.

## Handoff (2026-12-30): queue round 3, job 12, Tokyo (new back-streets lap)
Tokyo's lap is now 4915 m of back streets — Shiba-koen and Hamamatsucho lanes, Sakurada and
Shukutamichi, Hibiya-dori, the Diet quarter, one fast run on Daiichi Keihin — 29 corners (26
real), longest straight 800 m (`drive/checks/job12.mjs tokyo`, `tokyo-lap.png`). In
`build-tokyo.py` the hand-drawn landmark box (tower, palace gates, the Ginza clock) is always
fetched as fixed tiles whatever the lap passes near, so a lap outside the old swath still
builds. Design notes that mattered: a near-straight vertex with a nonzero fillet radius makes the
builder's turns overlap, so radii are 0 under 10° and leg-capped otherwise; dropping the
13 m zigzag vertex at the east end removed a 2.6 m effective hairpin that cost the careful
driver 56 wall hits; heights are capped at a 7.8% grade (limit 0.09) and the road is 9.5 m
half-width, which took the race from a 137 s field spread to 24.8 s and wall hits to 6-18.
`test.mjs` Tokyo fixture moved to 4915 m. `BUILD` raised to `2026-12-30.10`, tokyo's `rev` to 2,
medals and outlines re-run. `node drive/test.mjs` ok.

## Handoff (2026-12-30): queue round 3, job 12, San Francisco (new Lombard lap)
San Francisco's lap is now 2387 m around the Lombard Street switchbacks up Russian Hill —
down Vallejo and Jones, back over Columbus and Union — 15 corners (all real), longest
straight 498 m, 84 m of climb (`drive/checks/job12.mjs sanfrancisco`, `sanfrancisco-lap.png`).
The hand-drawn towers (pyramid, Coit, Salesforce) are now optional in `build-sanfrancisco.py`:
the lap does not pass the Salesforce tower. Start moved to the longest straight and the road
built at half-width 8.5 m: the race check counted 52 wall hits at 6.5-7.5 m, 15 at 8.5 (threshold
20). In `test.mjs` the SF block's fixtures moved with the lap (2387 m, 45-120 s laps, the
streets Lombard, Columbus, Union, Jones, Vallejo, Hastings Terrace; the 75 m hill and 3DEP
credit checks stay). `BUILD` raised to `2026-12-30.9`, sanfrancisco's `rev` to 4, medals and
outlines re-run. `node drive/test.mjs` ok.

## Handoff (2026-12-30): queue round 3, job 12, London (new City-lanes lap)
Job 12 of round 3 starts with London (`drive/checks/job12.mjs london`, top-down picture
`drive/checks/london-lap.png`, `node drive/test.mjs` ok). The Westminster lap is replaced by a
3482 m loop through the lanes of the City — Gracechurch, Lombard, Cornhill, Lime, Fenchurch,
Leadenhall, Mansell, Pudding Lane and back — 22 corners (21 real, angle ≥ 0.5 rad), longest
straight 770 m. `build-london.py` now treats the Westminster landmarks as optional (they sit
outside the new lap) and tolerates missing bridges. The lanes are built at half-width 8.5 m:
at 7 m the race check counted 39 wall hits (`raceOn` threshold is 20), at 8.5 it is 16. In
`test.mjs` the London block's hard-coded fixtures move with the new lap (3482 m, and the place
names are now Pudding Lane, Lombard Street, King William Street, Fenchurch Street, Mansell
Street). `BUILD` raised to `2026-12-30.8`, london's `rev` to 2, `node drive/tools/medals.mjs` and
`node drive/tools/outlines.mjs` re-run. Lisbon and Nice untouched.

## Handoff (2026-12-29, later): queue round 3, job 11 (Formula car, right side)
Job 11 of round 3 is done (`drive/checks/job11.mjs`, `node drive/test.mjs` ok). Cause, measured:
parts built mirrored (`side * x` with side -1) kept their triangle winding, so after smoothing
their normals pointed inwards on the right side. Fix in `faced()` (shapes.js): the `worked` cache
fingerprint is now the part's corner set (rounded to a micrometre, so a mirrored rebuild hashes as
the exact x-negation even when a curve or a triangulation differs in the last bits or picks a
different diagonal) plus its paint multiset; when a part's x-negated fingerprint is already
cached, `faced()` returns that part mirrored (positions and normals with x negated), so every
mirrored pair's normals mirror each other whatever the source winding. In the kits, a plate
thickness added in x now sits inside the side multiplication (`side * (… + w)`; car.js,
closed.js, junior.js, and `Math.sign(x) * (Math.abs(x) + w)` for the `for (const x of [-…, …])`
strake loops in closed.js) so the mirror is exact. The check builds every car class and, per
mirrored pair of connected parts, requires each triangle's x-mirror to exist with mirrored
normals: all 14 classes pass (1.6k-6.9k mirrored triangles each, 0 wrong). No BUILD raise: no
change to physics.js, cars.js or a track.

## Handoff (2026-12-29, later): queue round 3, job 10 (buildings, tunnels, floating things)
Job 10 of round 3 is done (`drive/checks/job10.mjs`, `node drive/test.mjs` ok; `BUILD` raised to
`2026-12-30.7`, rio's `rev` to 2, paris' to 2, sanfrancisco's to 3, and `node drive/tools/medals.mjs`
re-run). (A) Nothing solid stands in the road corridor any more: `buildWorld` now ends with
`clearCorridor` (world.js), which punches the corridor (inside the white lines, 0.25-4.2 m up) out
of every mesh that is not road furniture — kerbs, barrier walls, gantries, portals, lamp posts and
the tunnel roofs are marked `userData.furniture`, the tarmac/ground keep their textures — so a
building or landmark the lap goes through is hollow along the road (whole instances of instanced
meshes in the way are dropped). The check builds the scene of every menu track and fails on any
triangle in the corridor 0.3-4 m up: all 22 tracks clear. Fence posts and lamp posts no longer
stand on another part of the lap at a level crossover (`crossed` in world.js, `roofed` in
night.js). (B) Rio's portals: `build-rio.py` now marks a few metres either side of each tunnel end
(`portal`) and opens the terrain there too — the mapped tunnel way covers the mouth, so the ground
stayed up and the tunnel started as a white wall; 411 hole cells now (was 371). (C) Floating
buildings: `building_list` (build-auckland.py) now samples every grid corner under each footprint
(plus a cell's buffer) when picking the base, so a steep slope between the 4 m edge samples can no
longer leave the base in the air — worst float in Paris and San Francisco is now 0.02 m (was up to
3 m). (D) Doubled footprints: the same function drops any outline that sits inside a larger kept
one (95% covered), so Paris and San Francisco no longer draw two walls in the same place. The
rebuilds ran from the caches in /tmp/rio and /tmp/dord-sanfrancisco, and Paris over the network.

## Handoff (2026-12-29, later): queue round 3, job 9 (Eifel)
Job 9 of round 3 is done (`drive/checks/job9.mjs`, `node drive/test.mjs` ok; `BUILD` raised to
`2026-12-30.6`, eifel's `rev` to 2, and `node drive/tools/medals.mjs` re-run). `build-eifel.py`
now clamps every segment's width to at least 11 m (the road was 7-12 m, kart-track narrow), lays
6 m of grass run-off between the white line and the barrier (`VERGE` 2.2 → 6.0, verge grass as
before), and sets `kerbRadius` 70 so 154 kerbs go on the 68 corners (was 38). The rebuilt
`data/eifel.json` is the same 20.8 km lap; a prototype still has to brake for the real corners
(52 braking zones, slowest 18 m/s against a 93 m/s top). The build ran offline from the cached
OSM/DEM inputs in /tmp/eifel.

## Handoff (2026-12-29, later): queue round 3, job 8 (racing line)
Job 8 of round 3 is done (`drive/checks/job8.mjs`, `node drive/test.mjs` ok). `brakeAt` now judges
from the speed the car will have at the braking point, not the speed now: `paintLine` measures
the car's acceleration each frame (smoothed) and passes it in, and `brakeAt` projects `v0` forward
with it — so on a short straight, still accelerating, the red appears before the corner instead
of only at it (check: every braking zone on Auckland Domain with the kart and on San Francisco
and London with the prototype shows red ahead at the line's pace, and earlier on every zone while
accelerating). At sunset the red no longer turns white: a track palette's `line` is the road's edge
line (a colour), which used to clobber the theme's `line: {go, stop}` when merged (New York), so
`tone.stop` fell back to white — `paletteFor` now keeps the two apart (`roadLine`), and `golden()`
leaves the line's colours alone as it was meant to. Paint-only changes; `BUILD` and the medals are
untouched.

## Handoff (2026-12-29, later): queue round 3, job 7 (rain you can feel)
Job 7 of round 3 is done (`drive/checks/job7.mjs`, `node drive/test.mjs` ok; `BUILD` raised to
`2026-12-30.5` and `node drive/tools/medals.mjs` re-run). `gripOf` now takes the car: in the rain
a car with no downforce (kart, rental kart, thirties, buggy) holds `WET.noAero` (0.95) of the
rain's grip on top of `WET.grip` 0.76, and the line, the brakes and the pilot all use that same
per-car number, so the wet line is slower for them. Past what the tyres hold in a bend — flat out
through it, or on power or brakes into it — the rear now steps out (`WETBREAK` in physics.js's
`rolling`): a yaw kick that grows with the understeer excess, so the car slides on and the steering
can take it back, and the spin check can still catch it. Measured: the same flat-out inputs
through a bend hold dry (slide 0.8-1.0 m/s) and slide in the wet (5-6 m/s); a wet kart lap on Lonato
is 18% slower; a wet 12-kart race finishes 12/12 with no spins or hits; all wet medal laps stay
within the old bounds. The career's wet round (stage 1, round 2: Lonato) really starts wet —
`careerRound` calls `setWeather(Boolean(round.wet))`, which sets `track.wet`.

## Handoff (2026-12-29, later): queue round 3, job 6 (qualifying like the F1 games)
Job 6 of round 3 is done (`drive/checks/job6.mjs`, `node drive/test.mjs` ok). Qualifying now starts
standing 600 m back with the five red lights up: the pilot drives the car itself (`pilot`, pace 1)
until the lights are out and it carries 0.9× the line's speed — or 60 m short of the line, so the
lap can never time itself — and then control is yours, still before the line (`quali.auto` in
`qualiDrive`, main.js). The rivals' times are drawn before your lap (`quali.times` in `begin()`),
and your lap joins that same timesheet in `endQualifying`, so the grid comes off times that were
fixed before you drove. While you qualify, a ghost chases the pole: the pilot's lap stretched to
the best drawn time (`qualiGhost`, like the medal ghosts), shown by `drawGhost` during the lap and
on the map. No physics, car or track changed, so `BUILD` and the medals are untouched.

## Handoff (2026-12-29, later): queue round 3, job 5 (quitting keeps your result)
Job 5 of round 3 is done (`drive/checks/job5.mjs`, `node drive/test.mjs` ok). A race's result is now
scored the moment you cross the line (`scoredAt` in main.js's `race()`, calling `score()` there),
not 2.5 s later when the result screen comes up — so quitting between the flag and the next race
keeps it. The field's pace adapts at the flag too; the result screen still re-scores as the last
cars come in (a career round once, via `scoreOnce`; a season round's order is the latest). A missed
career stage now keeps its table on show (`career.missed`, shown by `showCareer`) until its next race
starts, when `careerRound` clears it; the stage still starts over and old saves load. No physics,
car or track changed, so `BUILD` and the medals are untouched.

## Handoff (2026-12-29, later): queue round 3, job 4 (career and season tracks)
Job 4 of round 3 is done (`drive/checks/job4.mjs`, `node drive/test.mjs` ok). The two kart stages now
run different kart tracks every round — rental karts on Sotteville, Lonato (wet) and Le Mans; karts
on Mariembourg and Hampton Downs at 10 laps — and no car track is in them (`ring` is out of stage 2).
A new season's tracks are ticked on the setup screen, car tracks and kart tracks alike, kept between
visits (`dord-drive.season-tracks`); with a kart (kart or rental, flagged `kart` in cars.js) the
default is the kart tracks (`kartMenu()` in tracks.js), otherwise the car tracks as before. Saved
careers and seasons still load (the stage-list test in test.mjs now asserts the new lists). No
physics, car numbers or track changed, so `BUILD` and the medals are untouched.

## Handoff (2026-12-29, later): queue round 3, job 3 (turn one)
Job 3 of round 3 is done (`drive/checks/job3.mjs`, `node drive/test.mjs` ok). On grids of 16 or more,
the first braking zone of the first lap (the first corner — `line.points[0]`) is now started in two
columns around the racing line (`holdColumn` in race.js's `mind`): every car ahead is followed while
the columns hold (the old `inLine` test only saw cars already on the line), braking is staggered —
the leader keeps the full approach speed, the last is held to a little over the corner's — and a
car rejoins the line only when there is no car within 40 m ahead. While the columns hold, the
pilot's speeds are read on the line (`speedShift`), not the lane beside it. Small grids (under 16)
start exactly as before. Check: 40 cars on Lisbon, Nice and Sotteville, first 30 s — nobody stopped,
rival spins 0/3/1 and wall hits 3/6/1, and a flat-out driver from P40 gains 1, 6 and 7 places (was
28). No physics, car or track changed, so `BUILD` and the medals are untouched.

## Handoff (2026-12-29, later): queue round 3, job 2 (rivals that can fight)
Job 2 of round 3 is done (`drive/checks/job2.mjs`, `node drive/test.mjs` ok). The cause was as
planned: `createRace` aimed the field at the racing line's own time (`lineTime`), which the pilot
beats by 1-4% (Sotteville rental: 70.4 s line against 66.7 s pilot), so with no best lap of yours
the whole field lapped seconds slow. The aim is now the calibrated pilot lap
(`pacing.a + pacing.b`), or your best if that is quicker. The suggested harder line for the rivals
was reproduced and measured instead of taken on trust: raising the line's grip/braking shares
makes the *driven* laps slower and the wall hits climb (wellington's walled hairpin: 4 hits to 22-41),
so the line is unchanged and `paceFor`'s cap stays at 1.04 — past that, driven laps get slower
again. What was added: the field adapts — after every career or season race `score()` reads your gap
to the fastest rival per lap and `adaptPace` moves the field's saved pace (`pace` on the
career/season, kept between visits, old saves load with 0) toward it, clamped to ±3 s a lap a race
and ±3..6 in all; `rulesOf`/the season's rules pass it to the race as `off`, coming off every
aim. Check: a simulated driver 4% quicker than the pilot wins career race 1 on Sotteville by 1.4 s
over 3 laps and race 2 by less; a 12 s win moves the next race's aims down 3 s. No physics, car or
track changed, so `BUILD` and the medals are untouched.

## Handoff (2026-12-29, later): queue round 3, job 1 (the quick ones)
Round 3 of `drive/QUEUE.md` is being worked on the same branch, job 1 done (`drive/checks/job1.mjs`,
`node drive/test.mjs` ok): the qualifying timesheet puts the name and the time in spans so the grid
shows `YOU  1:12.934` instead of `YOU1:12.934`; during your qualifying lap the map and the engine
sounds get no rivals until the timesheet comes up (`alone()` in `main.js`); and dry weather now has a
clear daylight sky and haze in both themes — the dark theme's sky was `#050a1e` (a full-moon night),
Eifel's `#060b14` with green fog and Rio's a dark `#0a1c56` against its "bright day" header, all now
daylight blues. Night (`?weather=night`, and Tokyo, New York's dusk) is unchanged: `moonlit()` still
paints its own black sky. No physics, car or track changed, so `BUILD` and the medals are untouched.

## Handoff (2026-12-29): the sessions are combined
`claude/project-thread-r8847t` now holds every session's work: Nice and New York (on the menu and in the
last career stage), Rio, Eifel (one-lap rounds), the Drift, Thirties, Buggy and Junior cars, the new
sounds, and rival personalities. Local only: nothing was pushed and pull request 74 is unchanged.
The four worst findings of `REVIEW-mistral.md` are fixed; **its other findings are not done**.
Also not done: multi-class (box MC), ghosts (box 4), the last check (box 6) and the second review.
Known: Rio logs a three.js "NaN position" warning for one geometry (it does so on `mistral-rio` too).

## Handoff (2026-12-28): where to pick up
Claude is low on usage, so Mistral takes it from here. Branch `claude/project-thread-r8847t`, pull
request 74, not merged. Merging deploys drive.dord.racing, so it waits for Yann and a review by a
fresh session (`REVIEW.md`).

**Where it stands.** Claude's last code is `aa41703`: the curve editor, drawn tracks up to 40 km and
grids of up to 40 cars. `node drive/test.mjs` passed on it. Nothing is half done.

Mistral is working through `drive/QUEUE.md` on top of `41b5f83`. Boxes 0 and 1 are done: the live
racing line (a row in the notes below, and `drive/public/data/medals.json` regenerated on this
Mac — the committed file was made on another machine and `node drive/test.mjs` failed on its
check here before any change, worst diff 0.09 s, `wellington.rally`), and the rivals' own paces:
quick front-runners to slow backmarkers (`RIVALS`/`EXTRAS` widened, the rubber band that pulled
stragglers back removed), steady all race with a small lap-to-lap variation, the Rivals setting
still moving the whole field, and the front few covering the inside once when you are about to
pass. Box 2 is done too: a rival with a car about a second behind for a few corners brakes
late or runs wide noticeably more often (spins stay rare; it never touches the attacking), and
the front few crack less than the backmarkers. Box 3 is done too: in races of 10+ laps the tyres
wear with use (`TYRES` in `physics.js`, grip and a cornering scrub, the racing line's colours use
the same worn grip), a stop on fresh ones is worth it in a 20-lap race (oval, simulated solo:
970.0 s with one stop at lap 10 against 975.1 s without; Paris: 2555.1 s against 2570.8 s), and
there is no pit lane — X (Period for the second player) or the Box button says "box this lap", the
car pulls to the side of the start straight at the line, stops a few seconds and leaves on fresh
tyres, a car in the pits cannot be hit, rivals stop on different laps and brake earlier as their
tyres wear, and the dash shows tyre condition. `BUILD` was raised and `medals.json` regenerated.
Box 3b is done too: the drawing board shows the lap length and Yann can set it (the whole
drawing, the saved one included, scales to it), a traced picture can be set down to 50 m across,
there is a "Kart track" choice next to countryside and city (8 m road, bends down to 6 m, small
verges, trees and grandstand scaled down, hairpins kept — the smoothing is gentler there), and a
"Rental kart" car tops out at about 70 km/h with the kart's manners (the Kart itself is unchanged;
racing line, rivals and medals work with the new car — `BUILD` 2026-12-29.2, medals regenerated).
A 1.28 km kart track laps in 68.3 s with the rental kart. Box 4 is done too: "Qualifying" is a
Start choice on the race and season setup screens (not with two players) — one timed lap alone
from a short run-up to the line, no rewind and no record, rivals given a time each from their pace
with a little luck (`qualifyingTimes` in race.js), a timesheet, then the race from the grid it
gives (`race.grid`); skipping from the pause menu starts you last, and in a season every round
qualifies first. In a test a quick lap is pole and a slow one last, at 9 and 40 cars. Box 5 is done too: measured in Node, `race.step` with 40 cars went from
484-527 µs to 331-376 µs per step (9 cars: 80-86 to 62-68 µs) by taking the
two `%` out of `locate`'s search loop (track.js, exact for its integer
range) and working out each car's sin/cos once a step instead of per
bumping pair (race.js) — a race with the same seed gives the same order and
times, bit for bit. A `?fps` in the address shows a small frame-rate
readout, and cars more than 500 m from the camera no longer get their
per-frame detail worked out (raceday). Draw calls per frame were not
measured: no browser was opened here — that is for Yann's Mac. Box 6 is done too: `drive/tools/sweep.mjs` runs every menu track × every
car × dry/wet as a seeded one-lap nine-car race and reports non-finishers,
cars put back on the road, wall hits, spins and any `NaN`. Its run came back
clean — all 200 combinations finished, nothing went not-a-number, nobody was
put back on the road (40-car one-lap races on wellington, paris and london
too) — so nothing was fixed and nothing was retuned; the wall-hit hotspots
(wellington's walled hairpin at s ≈ 1300, the truck on city streets) and the
things only a person can check are written down in `drive/BUGS.md`. That was
the last box on the list.

Round 2 (queue `drive/QUEUE.md`, "Jobs: round 2") is being worked top to bottom on the same branch.
Box 1a is done too: Circuit de l'Europe at Sotteville-sous-le-Val is on the menu (`?track=sotteville`,
1.1 km), the lap taken from OpenStreetMap's `highway=raceway` way 201662702 in
`tracks/sotteville.geojson` and built by `tools/build-sotteville.mjs` exactly like the drawing board's
"Kart track" choice, with the "© OpenStreetMap contributors" credit. The way as OSM draws it is
1144 m round, clockwise on a north-up map (OSM tags no direction; the published lap is about
1157 m at 8 m wide, run clockwise); a rental kart laps the built track in 1:08.05.
`node drive/test.mjs` passes with it, `outlines.json` and `medals.json` regenerated. No physics, car
or existing track changed, so `BUILD` was not raised.
Box 1b is done too: "Career" is on the title screen, four stages in `js/career.js` scored on
`season.js`'s `standings` (no second points system) — rental karts on Sotteville with one wet race,
karts on Sotteville and DORD Ring at 10 laps (pit stops count), GT on the oval, DORD Ring and
London, formula on the city tracks. Top three in a stage opens the next, rivals harder each stage
(rookie/9, pro/12, legend/16, legend/20), qualifying as in a season, progress kept under
`dord-drive.career` with "Start over" asking twice. Single races and seasons untouched; old saves
still load (the career is a new key, the season's is unchanged). `node drive/test.mjs` passes with
the career tests.
Box 2a is parked: pit lanes are cancelled for now — every track makes the old start-straight stop
again, and the whole lane feature (2a on the oval and DORD Ring, 2b on every other track with room)
is on branch `pit-lanes-parked`. `TYRES` went back to its earlier values with the revert.
Box R is done too: the racing line was not drawn at all. The cause was three r188 (the version the
import map pins): `Float32BufferAttribute` now copies the array it is given, so the line's colours,
written each frame into a separate array, never reached the mesh — the line was built once with
alpha zero and stayed invisible in every mode. `world.js` now paints into the attribute's own array.
There is a test that builds the world headlessly and checks the line mesh's colour buffer gets visible
alpha (it fails without the fix); it needs three installed and skips where it is not.
`node drive/test.mjs` passes with it.
Box T is done too: time trial and the daily challenge now start flying — the car is placed a few
seconds back already at the speed the line carries over the line (`flyingStart` in physics.js,
used by `restart` and by qualifying in place of its standing run-up), so the first timed lap counts;
races still start standing on the grid. In a test the pilot's first lap is within a few tenths of
its second on the oval, Paris and Sotteville. `BUILD` is `2026-12-29.4`; medals did not change (the
medals' pilot already kept its best flying lap). `node drive/test.mjs` passes.
Box K1 is done too: kart tracks (data `kart: true`, set by `trace` for drawn kart tracks and by
`build-sotteville.mjs` for Circuit de l'Europe) now get tyre walls — a red-and-white painted stack
rounding the edge — with the sponsor boards (only DORD, DRNDT and Vantage) proud of them, low
concrete behind, and no catch fence or grill; other tracks are drawn exactly as before. The road,
lap and wall behaviour are untouched (no BUILD change). A headless test (needs three installed)
checks a kart track has tyre walls and no fence while London and the Ring keep theirs.
`node drive/test.mjs` passes.
Box K2 is done too: seven more real kart circuits are on the menu in their own "Kart tracks" group at
the end of the track screen — Lonato (South Garda), Le Mans (Circuit Alain Prost), Mariembourg (Karting
des Fagnes), Hampton Downs go-karts, Trackhouse Motorplex (ex-GoPro), Orlando Kart Center and New
Castle (Indiana) — each an OpenStreetMap way kept in `tracks/<id>.geojson` and built by
`tools/build-kart.mjs` (the old `build-sotteville.mjs` is a thin wrapper over it) exactly like a drawn
kart track, credited "© OpenStreetMap contributors". Ways drawn counterclockwise are reversed, as kart
circuits are run clockwise (Hampton Downs checked against kartdirectory.racing and hamptondowns.com:
its published 530 m sprint and 840 m "Le Mans" layouts are clockwise; the OSM way is the full 767 m
loop). Where an outline pinched, the eased line is nudged apart (see the README's Kart tracks section),
which changed Circuit de l'Europe's line a little, so its `rev` is now 2. Seasons and the day's
challenge draw on `raceMenu()` — every menu track but the kart ones; the medal cabinet still lists all.
Adams (California) was skipped: nothing mapped as a kart circuit near it. `BUILD` is `2026-12-30.1`
(Sotteville's lap changed), `medals.json` and `outlines.json` regenerated, and `node drive/test.mjs`
passes with the kart-track tests (each file current, on the menu, flagged kart, 8 m wide, loadable,
tyre walls and no fence, and a rental kart laps Lonato and a kart laps the Trackhouse without touching
the barriers).
Box 3 is done too: the eight named rivals each have a character (clean/dirty × calm/hot-headed,
with a one-line read shown on the grid before the lights and as the row's title) — dirty ones dive
later and lean to a car's width alongside you, hot-headed ones attack more often, and nobody swerves
or brake-blocks. Contact with you grows a grudge kept in `dord-drive.grudges` through a season or
career (`settle()` fades the rest at the result), shown on the grid as `holds a grudge`; a rival
with one fights harder. No `lap` changed — `quickOvalStart` and the `raceOn` limits still pass, and
`node drive/test.mjs` passes with the personality and grudge tests.
**Next**, only as Yann asks:
1. Yann's notes on the curve editor, long tracks and big grids, none of them tried by Yann yet. The
   frame rate with 40 cars is unmeasured on their Mac (it held 60 fps with 9).
2. A fresh review of what none has seen: the rewind, truck, night, podium, motorbike, London, the
   menu, the driving screen, the rivals, the curve editor and the big grids.
3. Yann merges.

**To work on it.** Yann plays your changes with `npx wrangler dev --config drive/wrangler.toml`: the
private copy on claude.ai stays on `aa41703`, and only Claude can update it or read its lap log. Run
`node drive/test.mjs` (some minutes, ends `ok`). After a physics, car or track change, raise `BUILD`
in `telemetry.js` and run `node drive/tools/medals.mjs` first.

Yann's race list, in the order it was given:

| # | Asked | State |
|---|---|---|
| 1 | Lap timer keeps running after the chequered flag | **Done**: it stops on your race time |
| 2 | Choose your grid slot, or random | **Done**: "Start" on a race's setup screen (On pace, Random, P1 to P9), kept between visits |
| 3 | Cars in DRNDT livery | **Done**: FAB and OPU (`LIVERIES` in `raceday.js`) |
| 4 | Vantage sponsors on walls and cars | **Done**: SON and HAI run Vantage, every rear wing carries its plate, and it has barrier runs |
| 5 | Sponsors fill the full height of the barriers, one sponsor for a few hundred metres, then the next | **Done**: `RUN` and `UNIT` in `world.js` |
| 6 | Better rivals (24 s behind over 3 laps was too much; then P9 to P1 in a quarter oval) | **Done in simulation, not yet driven by Yann.** Rivals are flat out on straights like you (their pace shows in the bends), with a difficulty choice (Rookie, Pro, Legend). A simulated driver starting P9 on the oval is about P3 after a quarter lap and finishes P1 to P3 on Pro |
| 7 | Arcade collisions that can spin you | **Written, not yet driven by Yann.** `SPIN` in `physics.js`, `twist()` and `bump()` in `race.js`: your own mistakes spin at 7 m/s of closing speed, a rival running into your back needs 13 |
| 8 | Choose the number of laps | **Done**: "Laps" on the setup screen, 1 to 20 |
| 9 | Longer, NASCAR-style oval | **Done** |
| 10 | Rivals named FAB, OPU, SON, HAI, AST, SOL, TER, LUN | **Done** |
| 11 | Front wheels show less lock at speed | **Done in Chrome, not yet driven by Yann.** `setSteer()` in `car.js` shows full lock at rest, half at 72 km/h and about a fifth at 300 km/h; physics untouched |
| 12 | A San Francisco lap | **Rebuilt from Mistral's, not yet driven by Yann.** See "San Francisco" above. In simulation a careful lap is 2:26 with no wall hits and the rivals race it; checked in Chromium in both themes, on a phone-sized screen and in a race |

Before merging: check the Cloudflare DNS for a `drive` record, because the deploy would
overwrite it without asking (the pull request says so too).

### Yann's notes from driving it (28 December)

| Asked | State |
|---|---|
| Rivals never attack from behind | **Done in simulation, not yet driven by Yann.** See the race paragraph above |
| Escape for the menu, with shortcuts and map credit; only Pause on the driving screen | **Done** |
| Gear, speed and gaps bottom middle; map bottom left, full or close up; smaller mini sectors | **Done** (M switches the map) |
| Rivals' last three sectors on the tower, in colours | **Done** |
| Phone: smaller screen furniture, landscape, halves for brake and throttle, tilt to steer | **Done in emulation, not tried on a real phone.** Tilt needs the phone's browser, not the Claude app |
| A less cluttered start menu, like a video game's: less on each screen, more steps | **Done**, see "The menu" above. Checked in Chromium with keys, mouse and a stand-in gamepad, at desktop and phone sizes; not yet tried by Yann |
| Bezier curves in the track editor, to edit a drawing better | **Done**, see "Your own track". Checked in Chromium with a mouse and emulated touch; not yet tried by Yann |
| No 9 km limit on a drawn track | **Done**: 40 km |
| A grid of 40 cars, if the computer can take it | **Done**: "Cars" on the setup screen. About twice the script time a frame on a small machine with drawing skipped; not yet measured on Yann's computer |
| Are all my laps still tracked? | **Done**: race, season and 2-player laps are recorded too, each with its `mode` (the private copy only) |
| A racing line that reacts live to how fast I'm going, blue to red like the F1 games', not fixed braking zones | **Done in simulation, not yet driven by Yann.** The path is still the ideal line for the car; only the colours change, repainted each frame for the stretch ahead of the car (`brakeAt` in `line.js`, `paintLine` in `world.js`): blue flat out, yellow lift, red brake hard, fading out in the distance. Full / Braking only / Off on the pause button, L or the settings row, default Full. Checked in simulation on the oval, Paris and San Francisco in formula, kart and truck, dry and wet: a car braking when the line turns red makes the tightest bend without running wide (one that never brakes spins), and the same bend shows no red at corner speed |

Added since: the London lap (see "London").

### The night of 27 December

Yann asked for anything that makes the game better, overnight. Done: sound, tyre smoke, skid
marks and sparks, the Lisbon, Tokyo, new San Francisco and Wellington laps, DORD Ring, nine cars to pick from
(see "The cars", a kart, a truck and a motorbike among them), a map in the corner, B to look back, lap medals, a ghost to chase for each
medal, a medal page with a challenge for each day, drift points, a rewind, two players on one keyboard, sunset and night settings, a podium, a pause, a track you draw
yourself, a season over every track, a
gamepad (tried with a pretend one only, never a real one), a TV replay, a garage to paint your
car, shorter run-offs where buildings stood inside them (three on the Domain, one in Paris;
`test.mjs` now checks for that on every track), rain (see "Rain"; its grip and looks are a first
guess), photo mode (see "Replay"; saving is untried on a real phone), less smoke from a spin and
the fixes from a second code review.
Yann has since played it and won a season; most of this has had no notes back yet.
