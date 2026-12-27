# DORD Drive

A small browser driving game, built for fun: laps of a banked oval now, street circuits next.
It goes to drive.dord.racing from its own Worker and shares nothing with the calendar site's build.

## Run it
Once:

```
npm ci
```

Then the game, on http://localhost:8787:

```
npx wrangler dev --config drive/wrangler.toml
```

And after any change to the track or the physics:

```
node drive/test.mjs
```

No build step: plain ES modules, with three.js 0.188.0 from jsDelivr (the import map in
`public/index.html`). A push to `main` that touches `drive/` deploys it.

## Files, in `public/`
| File | What it holds |
|---|---|
| `js/track.js` | A track is a closed list of points about 1 m apart. `makeOval()` builds the first one |
| `js/physics.js` | The car. The `CAR` numbers at the top decide how it feels |
| `js/world.js` | Road, kerbs, barriers, catch fence, gantry, buildings, all generated from the track |
| `js/car.js` | The open-wheeler, the same shape as on durandet.studio |
| `js/input.js` | Keys and touch buttons |
| `js/main.js` | The loop, the cameras, the HUD |
| `js/theme.js`, `style.css` | 3D colours, HUD colours (DORD's white and blue, dark and light) |

## Keep
- Keys are read by position (`KeyW`, not "w"), so ZQSD works on AZERTY by itself.
- Every change works in both themes and on a phone.
- `track.js` and `physics.js` stay free of three.js, so the test runs in Node.
- For OpenStreetMap data, keep a visible "© OpenStreetMap contributors" credit.

## Next
Yann's order (2026-12-27): the oval, then Auckland, then Rouen.

1. Tune the handling from Yann's feedback.
2. **Auckland**: `tracks/auckland.geojson`, about 6.1 km, anticlockwise. Points run in driving
   direction; take the first as the start line. The ends are 10 m apart and need joining.
   - Turn lon/lat into metres, smooth the line, resample every metre with `psi` and `kappa`.
   - The buildings exist: `next/city.json` in `YannDurandet/yann-durandet-portfolio`
     (durandet.studio). x is metres east and z metres south, with the Sky Tower at
     (-161.8, 661.9). `b` rows are `[height, base, outline, ...holes]` in fifths of a metre
     (outlines are flat x, z pairs); `f` rows are houses, `[height, dx, dz, ...]` in metres,
     each pair added to the one before. With that mapping the line runs through no building,
     and there are buildings all the way round. `next/city.js` shows how to extrude them.
     Credit OpenStreetMap and LINZ on screen, as that site does.
   - They replace `cityBlocks()` in `world.js`, which only suits the oval.
   - It is hilly: give each point a height `y`, used by `height()` in `track.js`, by the
     physics and by the ground.
3. **Rouen**: `tracks/rouen.geojson`, about 4.4 km, anticlockwise, with two river bridges. By
   the cathedral it goes through Tunnel Saint-Herbland, not the street above. Buildings from
   OpenStreetMap footprints. Lookups search near the last point, so a track may cross itself.
4. Only if Yann asks: engine sound, a ghost of the best lap, gamepad support.
