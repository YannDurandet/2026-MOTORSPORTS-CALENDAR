# Eifel — the Nürburgring Nordschleife (session 5)

A country circuit on the real Nordschleife, 20.8 km: OpenStreetMap's relation 38566
("Nürburgring Nordschleife"), 53 `highway=raceway` ways stitched in driving order and kept in
`drive/tracks/eifel.geojson` (each segment keeps its OSM `name` and `width` tag there). The loop
closes at 20 766 m and runs **clockwise** on a north-up map, as the ways' `oneway=yes` has it; the
start line is where the geojson begins, at the end of Döttinger Höhe. No geometry is invented:
the centreline is the OSM way, the road width is each way's `width` (7–12 m, ramps eased over ~40 m
so the road never pinches), and the heights are the Terrain Tiles at **zoom 15** (~3 m a pixel),
smoothed over 20 m and capped at 20.5% grade — the road climbs 339 m to 628 m (289 m of climbing),
so the real climbs, drops and crests (Hatzenbach, Quiddelbacher Höhe, the Fuchsröhre dip,
Sprunghügel, …) are in it. The **Karussell** (and the Mini-Karussell) get their banking from the
same tiles' cross-slope across the tarmac there, eased in over 40 m and capped at 7.4° — the
concrete bowl, measured, not made up (about −7° at its entry, inside down, as a right-hander's
banking should be).

What was checked it against:

- The lap, the corner names and the widths all come from OpenStreetMap itself (`api.openstreetmap.org`,
  tile by tile; relation 38566's 12 connector ways fetched by id). 53 ways, closed loop, 20 766 m.
- The heights and the Karussell's banking come from the AWS Terrain Tiles at z15, the finest there
  is. The credit "© OpenStreetMap contributors · Terrain Tiles" is in the data and shows on the
  track.
- The look is the forest the Ring runs through: OSM `natural=wood` / `landuse=forest` polygons
  become ~9 000 trees (batched per 220 m square, so only the ones near the car are drawn) and the
  darker lawn under them, plus the mapped `natural=tree` nodes beside the road. Grass verges run
  from the white line to the barrier, which stands 2.2 m out (`margin: 2.2`, `verge: 'grass'`),
  and `lowBarriers: true` makes world.js draw the low parapet + rail (0.75 m, short posts every
  2 m) instead of the 3.8 m catch fence — a ~3-line change in world.js, nothing else. No buildings,
  no grandstands, no tall fences. Graffiti is sprayed on the tarmac of ten seeded straights by
  `js/eifel.js` (`graffiti` landmark kind). Sponsors stay DORD, DRNDT and Vantage (world.js's
  SPONSORS).

Files: `drive/tracks/eifel.geojson` + `drive/tools/build-eifel.py` (builds
`drive/public/data/eifel.json`, 2.3 MB), `drive/public/js/eifel.js` + `eifel-palette.js` (misty
forest-green palette). Registered in `tracks.js` (own palette, fog 360–2200 m), `career.js` stage 4
(one id in the list — the career test compares stage 4 with the menu), and the `index.html`
description. `city.js` only gains the `EIFEL_LANDMARKS` import; `world.js` only the three
`lowBarriers` lines. `BUILD` raised to `2026-12-29.3`. race.js, physics and the menus untouched.

Tests: an Eifel block in `drive/test.mjs` (length 20 761 ± 300 m, a driven lap ~8:40, walls hold,
road smooth/grade/pinch/above water, corner names, Karussell banked > 0.09 rad, low barriers,
> 3 000 trees, graffiti present, racing line on the road) plus `raceOn(eifel, null)`;
`outlines.json` and `medals.json` regenerated; `node drive/tools/sweep.mjs eifel` (every car, dry
and wet) clean; `node drive/test.mjs` ends ok.

For session 1 (box M): the track id is `eifel`, on the menu between Rio and DORD Ring, `rev: 1`.
Seasons and the daily challenge pick it up from the menu as usual. Nothing else in the game knows
about it.

Performance: it is four times longer than the other tracks, so the ground is a 10 m grid over the
whole 5.8 × 5.2 km the Ring covers (638 × 515, coarse 40 m cells far from the road, 160 m tiles
near it), and the road, barriers and sponsor panels are the usual 240 m chunks — all frustum-culled
per chunk, so only what is near the car is drawn. Trees are instanced per 220 m square. 40 cars at
60 fps is the box-5 measurement on Yann's Mac; in Node a 40-car grid on Eifel simulates as fast as
on the shorter tracks (the locate search is per-chunk).
