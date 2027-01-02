# New York: Port Imperial

The lap of a street Grand Prix that was planned and never run, on the New Jersey bank of the Hudson
(Weehawken and West New York), facing Manhattan. It replaced the two-bridges lap on 2 January 2027
(`rev: 2`). The Grand Prix's name and branding are not ours: don't use them in the game.

## The lap: 5.0 km, clockwise, 47 m up and down

Start by the ferry terminal on Avenue at Port Imperial, left and right through the Cooper Place
kink, over the light rail, up Pershing Road (6.7% at most), the left-right onto Boulevard East,
along the top of the Palisades, right at Donnelly Park into 60th Street, down Anthony Defino Way to
the hairpin, and back along Port Imperial Boulevard and Imperatore Place.

- Every corner of the published layout is on a street OpenStreetMap has. The line is 1.4 m from the
  mapped street on average and 9 m at most, where a street corner was too tight to race round.
- OpenStreetMap calls Anthony Defino Way "Hillside Road", and has no name for Cooper Place,
  Imperatore Place and the hairpin's link. Those names are the published layout's.
- Heights are the real ones, smoothed. The climb to the light-rail deck is spread out: the real
  bridge is about 11%, and the tests allow 9%.

## Files

- `tracks/newyork.geojson`: the design (corners, radii, widths, heights, start, run-offs).
- `tools/build-newyork.py`: builds `public/data/newyork.json`. Real ground, cliff included; the
  light rail's bed under the deck; woods on the cliff, kept low along Boulevard East so that
  Manhattan shows; every tall building of the skyline from OpenStreetMap, setbacks and all.
- `public/js/newyork.js`: draws the skyline, the light rail, the ferries and the water towers.
- `public/js/newyork-palette.js`: the brick-and-glass colours, dusk in the dark theme.

## Tests

The New York block in `test.mjs`, its race and its 40-car start; `node drive/tools/sweep.mjs newyork`.
