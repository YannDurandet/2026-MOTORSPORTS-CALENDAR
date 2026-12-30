# Nice (session 2) — notes for session 1

Boxes 5a and 5b of `drive/QUEUE.md`, done on branch `mistral-nice`.

## What is here

- `drive/tools/build-nice.py` — builds `drive/public/data/nice.json` from `drive/tracks/nice.geojson`,
  the way `build-london.py` builds London: OpenStreetMap (© OpenStreetMap contributors, ODbL — the
  credit string is in the data) for roads, buildings and trees; the Baie des Anges and Port de Nice
  relations for the sea and the port; Terrain Tiles for the ground far off. Re-run from the repo
  root: `python3 drive/tools/build-nice.py` (options `--cache DIR`, `--out FILE`).
- `drive/tracks/nice.geojson` — the lap as straights that meet at corners, with one radius and one
  street name per corner, plus the width/height spots beside it. Edit it in geojson.io, move a
  point, run the build again.
- `drive/public/data/nice.json` — the built map (generated; commit it like the other tracks' data).
- `drive/public/js/nice.js` — the hand-drawn landmarks: the Negresco dome, the castle on the
  Colline du Château, the palms, the port's boats, the pebble beach. Original shapes, no logos.
- `drive/public/js/nice-palette.js` — the palette (no three.js import, so `tracks.js` can load it
  in Node).
- Small edits in shared files, as the session rules ask: `tracks.js` gets the `nice` entry (with
  `NICE_PALETTE`), `city.js` gets the pastel-fronts look for `data.nice` and the Nice landmarks in
  the drawn map. `test.mjs` gets the Nice block (id, credit, closes, length, a run, barriers,
  road-surface loop, place names, racing line, clear of buildings, the 5b landmark asserts),
  `raceOn(nice, null)` and a formula/truck rivals-finish loop.

## The lap

5146 m, clockwise (the sea on the right on the Promenade): start on the Promenade des Anglais
heading east, Quai des États-Unis, round the foot of the castle hill on Quai Rauba Capèu, Quai
Lunel, Quai de la Douane into Port Lympia, up through the old town to Place Garibaldi, along
Boulevard Jean Jaurès at grade to Place Masséna, Rue Masséna and Avenue de Verdun, Rue de la Buffa,
down Rue de Rivoli and east onto the Promenade again. Checked against the OSM ways and relations.

Two deliberate choices, per "if a street there is too narrow or not joined up, choose the nearest
that works and say so":

- The Tunnel André Liautaud under Masséna is not used — the builds stay at street level, so the
  lap goes around Place Masséna on Boulevard Jean Jaurès and Rue Masséna instead.
- Near the west end of the Promenade, OSM maps the two carriageways about 10 m apart; the lap
  uses the eastbound one only and joins it from Rue de Rivoli, so the road never runs beside
  itself closer than 43 m.

## What session 1 / box M must do

`nice` is `parked: true` in `tracks.js` on purpose: this session must not touch the career, and
the existing career test deep-equals `STAGES[3].rounds`. When box M brings the branches together
(and per box 5b "add it to the last career stage"):

1. remove `parked: true` from the `nice` entry in `drive/public/js/tracks.js`;
2. add `'nice'` to `STAGES[3]` (the last career stage) in `career.js`;
3. then regenerate what iterates the menu: `node drive/tools/outlines.mjs` and
   `node drive/tools/medals.mjs`, and run `node drive/test.mjs`.

`BUILD` in `telemetry.js`, the README Handoff and `QUEUE.md` were left alone per the session
rules. If session 1 applies the round-2 rule "raise BUILD when a track changes", that is the
moment for it (a new track was added; no existing lap changed, so no records are lost either way).

## Checks

`node drive/test.mjs` ends `ok` (the Nice block plus `raceOn(nice, null)` and formula/truck
rivals all finishing). `node drive/tools/sweep.mjs nice` runs every car dry and wet with nine-car
fields: nobody fails to finish and nobody is put back on the road. The 60 fps with 40 cars figure
is render-side; this session could only verify it by simulation (the 40-car grid test in
`test.mjs` and the sweep), not by a browser measurement.
