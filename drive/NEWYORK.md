# New York (session 4) — notes for session 1

## What is here

- `tracks/newyork.geojson` — the design: the lap as straights meeting at corners, with widths,
  heights, start and run-offs (read by `tools/build-rouen2.py`'s `read_design`).
- `tools/build-newyork.py` — builds `public/data/newyork.json` from OpenStreetMap + Terrain Tiles,
  like `build-london.py`. Re-run with `python drive/tools/build-newyork.py` (about 250 MB of
  downloads cached in a temp dir; `--cache DIR` to keep them).
- `public/data/newyork.json` — the built map. Credit: `© OpenStreetMap contributors · Terrain Tiles`.
- `public/js/newyork.js` — the hand-drawn look: the two suspension bridges, water towers on roofs,
  yellow cabs parked behind the walls, glass towers on the skyline (`NEWYORK_LANDMARKS`).
- `public/js/newyork-palette.js` — `NEWYORK_PALETTE`, brick-and-glass colours laid over `theme.js`.
- Shared files touched, small: `public/js/city.js` (one import + one merge for the landmarks; a new
  facade style `BRICK` = 10 with `brick`/`mortar` uniforms; a `data.brick` branch in the building
  loop), `public/js/tracks.js` (the entry, with `palette`), `test.mjs` (a New York block plus
  `raceOn`/`fullGrid` calls). Nothing else: `BUILD`, the career, `README` Handoff, `QUEUE.md`,
  `outlines.json` and `medals.json` are untouched — the track is `parked`, so it is off the menu
  and those files do not cover it yet.

## To put it on the menu (box M)

`tracks.js`: drop `parked: true` from the `newyork` entry, then add it to the last career stage
(box M does the stage list). Then run `node drive/tools/outlines.mjs` (menu card shape) and
`node drive/tools/medals.mjs` (medals for the new length), and the tests.

## The lap: 6.6 km, on real streets

Start on Pearl Street by the Seaport, round the Water/Fulton/Front Street jogs, up Pearl Street
past the Civic Center, over Park Row to Chatham Square, up the Bowery to Canal Street, onto the
Manhattan Bridge (OSM ways 46179210/46179217/46189305), over the East River to Adams Street in
DUMBO, south through York and Bridge Streets to Tillary Street, west and back north over Sands
and Prospect Streets to Old Fulton Street, then over the Brooklyn Bridge (OSM way 46177152) and
home. 21 corners, all 17–22 m radius, no self-crossing anywhere (nearest approach of the lap to
itself is over 45 m). `places` names Pearl, Bowery, Canal, Manhattan Bridge, Adams, York, Bridge,
Prospect, Gold, Tillary, Sands, Old Fulton, Brooklyn Bridge, South, Peck Slip, Water.

The queue asked for "about 6 km"; the streets give 6.6 km, 1.2 km of it the two bridges — that is
what joins the two bridge landings up without crossing the FDR Drive or itself. Longer loops (the
Battery and the West Side to the west, the Navy Yard to the south) do not connect in the mapped
data without crossing the FDR or retracing, so they were left out.

## Streets that would not join up (chose the nearest that works)

- Adams Street has a gap between Sands and Prospect Streets in the map; the lap goes round it over
  the unnamed block on the Prospect Street alignment (signed as Prospect Street).
- The Manhattan Bridge's Manhattan end is reached by its approach from Canal Street; the last
  corner pair there (Canal/Bowery) is signed Canal Street.
- The Brooklyn Bridge's Brooklyn end leaves by the Brooklyn Queens Expressway ramp to Old Fulton
  Street; the short unnamed link is signed Old Fulton Street.

## The bridges

Both decks are drawn 16 m over the rivers (the real mid-span heights are much more); the ramps are
200 m at 6.5%, under the 9% the tests allow, and the road is never in the water. The suspension
spans (towers, cables, suspenders, lamps) are `kind: 'suspension'` marks in the data, drawn by
`newyork.js`; the deck itself is the road, and `bridges` lists the two spans.

## Tests

`node drive/test.mjs` has a New York block (length 6590 m ±150, a 380 s run with laps in 90–190 s,
hits < 40, heave, barriers, per-metre step/grade/pinch/above-water, the map credit, the bridge
places, two decks up over the river, the racing line on the road, `clearOfBuildings`), plus
`raceOn(newyork, null)` and `fullGrid(newyork)` (40 cars) with the other tracks. All pass.
`node drive/tools/sweep.mjs newyork` is clean.
