# Rio de Janeiro (session 5)

A street circuit on real roads, about 5.4 km: along Copacabana's Avenida Atlântica (the beach on
the right, running north-east as OpenStreetMap's one-way says), up Avenida Princesa Isabel, through
the **Túnel Novo** to Botafogo, along the bay's shore streets (Av. Lauro Sodré, Rua General Góis
Monteiro, Rua Álvaro Ramos, Rua Fernandes Guimarães, Rua Arnaldo Quintela, Rua General Polidoro,
Rua Real Grandeza) and back through the **Túnel Velho** to Praça Vereador Rocha Leão, then down Rua
Siqueira Campos to the beach again.

What was checked it against:

- The lap, the street names, the tunnels and the running direction all come from OpenStreetMap
  itself: `drive/tracks/rio.geojson` holds the corners snapped to road centrelines, routed over the
  road graph (no invented geometry). Av. Atlântica is `oneway=yes` north-east there, and the lap
  runs it that way; both tunnels are `tunnel=yes` ways. Lap length 5434 m as drawn (the road path is
  5.8 km; the filleted racing line 5.4 km).
- The coast (Atlantic + Guanabara Bay) is the right-hand side of the mapped `natural=coastline`,
  closed far out to sea, so the water reaches past the ground frame. The heights are the Terrain
  Tiles, min-filtered to cut the roofs a radar surface picks up in the city.
- The tunnels really go under hills (70–90 m of DEM above them), so the road dips 5.6 m under each
  portal with ramps; both are roofed in the game (`tunnels` in `data/rio.json`, portals with the
  tunnel's name over the way in).

Files: `drive/tracks/rio.geojson` + `drive/tools/build-rio.py` (builds `drive/public/data/rio.json`),
`drive/public/js/rio.js` + `rio-palette.js` (the look: sand and the wave-paved calçadão with palms
along Copacabana, Sugarloaf and the Morro da Urca in the bay, the Christ statue on the Corcovado on
the skyline; warm day palette with `sand`). Registered in `tracks.js` (own palette), `career.js`
stage 4 (one line — the career test compares stage 4 with the menu, so the new city track has to be
listed there; box M can take it from there), and the `index.html` description. `city.js` only gains
the `RIO_LANDMARKS` import. `BUILD` untouched, README Handoff untouched.

Tests: a Rio block in `drive/test.mjs` (length, a driven lap ~1:49, walls hold, road smooth/grade/
pinch/above the sea, street names, both tunnels roofed and narrow, the beach landmark present, the
racing line on the road) plus `raceOn(rio, null)`; `outlines.json` and `medals.json` regenerated.
`node drive/test.mjs` ends ok.

For session 1 (box M): the track id is `rio`, on the menu between London and DORD Ring, `rev: 1`.
Seasons and the daily challenge pick it up from the menu as usual. Nothing else in the game knows
about it.
