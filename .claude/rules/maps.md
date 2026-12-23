---
paths:
  - "data/venues/**"
  - "data/trackTiming.json"
  - "src/components/*Map.astro"
  - "src/lib/*Map.ts"
  - "src/lib/venues.ts"
  - "src/lib/trackTiming.ts"
  - "src/pages/venue-map/**"
  - "src/pages/map-detail/**"
  - "scripts/fetch-venues.mjs"
---

## World map
`src/components/WorldMap.astro` draws a world map at build time: Natural Earth countries (`world-atlas` 1:50m, simplified in `src/lib/worldMap.ts`) as inline SVG, a pin per track from `tracks.json` `lat`/`lng`, and a panel whose country picker lists each country's tracks. It shows without JS; the script adds country click → zoom + list, pan/drag, and zoom buttons. Used on `/tracks` (every track, `tall` stage: 16:10 and edge to edge on phones; tracks with no event in `DEFAULT_CALENDAR_YEAR` are grey) and on both series templates (`seasonMapPoints()` in `src/lib/seriesMap.ts`: numbered pins per round; rally rounds have no coordinates, so their country is tinted instead).

- **Detail on zoom.** The page carries simplified outlines (~45 KB gzipped). Past 2.5× zoom the script fetches the full 1:50m outline of each country in view from `/map-detail/{key}.json` (`src/pages/map-detail/[key].json.ts`, one static file per country) and swaps it in.
- **Pins, then tracks on the map.** Pins show the track's name on hover. Once a track's lap would be at least ~110 px long on screen, its drawing is placed on the map itself at real size: the SVG's paths (fetched from `/track-svg/{file}`) are scaled so the longest path equals the lap length (`lengthKm`, from the layout the pin draws) and centred on `lat`/`lng`, north up. Clicking a pin zooms straight in on its track. The drawings are stylised, so the shape and size are right but they don't line up exactly with real roads. A track with a venue plan (see "Venue maps") is drawn from its real OSM lap instead.
- **Preview.** A click on a pin opens its `preview` in the panel (drawing, place, layouts, next events or the season's rounds there, link to the track page) instead of leaving the page; without JS the pin is a plain link.
- **Phones.** Under 600px every map is portrait (70% of the screen height) and opens on the slice of the world holding the most pins (rally countries count). Until it is zoomed, a vertical swipe on it scrolls the page.
- **Never an empty view.** A pinch or wheel step that would leave no track, rally stage or rally country on screen is ignored; up close a drag stops with the track still in view; **+** heads for the nearest track. Route any new gesture through `steer()`, not `apply()`.
- Colours are the `--map-*` tokens: blue gradient ocean, white land, light grey borders, the same in both themes.
- Every track needs `lat`/`lng` (`npm run check` fails otherwise).
- Series pages pass `wheelZoom={false}` so the wheel scrolls the page (Ctrl/⌘ + wheel still zooms).
- The plan for the next phases (track layouts on zoom, interactive venue maps) is in the Claude doc "Interactive track maps plan".

## Venue maps (OpenStreetMap)
`src/components/VenueMap.astro` draws a track's venue plan on `/tracks/{slug}` (below the specs) from `data/venues/{slug}.json`: every layout OSM maps as a `type=circuit` relation (chips switch them; the one nearest the track's own length opens), pit lane, start/finish line, corner names (overlapping names are dropped), grandstands (names behind the Stands button and in a list), gravel traps, buildings near the track and car parks. Static SVG at real scale; the script adds layout switching, zoom (buttons, double-click, Ctrl/⌘ + wheel) and drag. The world map draws the same lap (from `/venue-map/{slug}.json`) instead of the stylised SVG once zoomed in, and a pin click fits the venue.

- **Fetching.** `npm run venues:fetch -- silverstone monza` (or `--f1` for the season's F1 venues, `--all`) reads the main OSM API (`api.openstreetmap.org`) one request at a time. Re-run a slug to refresh it, and after changing a track's `lat`/`lng` (`npm run check` fails when a file's origin differs from the pin). In a cloud session Node needs `NODE_USE_ENV_PROXY=1` to use the proxy.
- **Licence.** The data is © OpenStreetMap contributors, ODbL. Every page that draws it shows the credit with a link to openstreetmap.org/copyright; keep it.
- **What counts as a lap.** `type=circuit` relations and `route=raceway` routes (Le Mans' 24-hour circuit). A venue with neither, or whose relations are none of them the track's lap (Croft, Red Bull Ring, Daytona's oval), gets the loop of `highway=raceway` ways closest to the track's `length` (within 15%; `lapLoop()` in the script), named after the matching layout's label (Miami, Ruapuna); when it is the only circuit the plan is framed on it. Failing that, all its raceways become one "All mapped track" layout (it can include link roads and infields). Water: the sea is built from `natural=coastline` (land on its left), plus lakes, rivers and harbours.
- **World map.** It draws the OSM lap only when the chosen layout is within 15% of the track's length (`worldMapCircuit()`); otherwise (Nordschleife, ovals with infield courses) it keeps the stylised SVG.
- **Gaps.** 133 of 139 tracks have a file. Temporary street circuits are sometimes mapped as `temporary:highway=raceway` (Berlin Tempelhof), which counts. The 6 OSM doesn't map (London, Tokyo, Sanya, San Diego, Gold Coast, São Paulo) have none; San Diego's only trace is a few fragments tagged "Coronado Street Course", too broken to draw. Sectors and the starting grid aren't in OSM: see the next bullet.
- **Sectors, timing line, grid.** Our own data, in `data/trackTiming.json`: per slug, the circuit (by its name in the venue file), the timing line, the S1 and S2 points, the sector lengths the FIA prints under its map (`sectorKm`) and the speed trap (the FIA's "T", not a timing line), in the venue plan's metres. Read off the FIA's F1 circuit maps (event notes; the PDFs are in `agent-tasks/reference documents/fia-circuit-maps/`, local only) after fitting each map to the OSM lap. `src/lib/trackTiming.ts` snaps the timing line onto the lap, orders the lap by the track's `direction`, and places S1 and S2 by `sectorKm` from the timing line (scaled to the OSM lap; a lap more than 8% off the FIA total draws nothing), else by snapping the S1/S2 points. An entry whose S1 doesn't come before S2 draws nothing. It lays out 22 grid slots (8 m stagger) behind the OSM start line when one is within 400 m of the timing line, else behind the timing line, on the FIA `pole` side; no `pole` (COTA, Suzuka), no grid. Done for 21 of the 23 F1 venues; Lusail and Madrid are left out because their OSM laps aren't the F1 lap. `npm run check` checks each entry names a venue file and circuit.
- **Hand placement.** For a track with no usable OSM lap, `mapPlacement: { rotate, flip? }` (set for Gold Coast, São Paulo and Sanya, fitted to OSM's streets around them; London and Tokyo still need one) in `tracks.json` turns the stylised drawing on the world map (degrees clockwise) and mirrors it, so it lies north-up like the real circuit. Its size already comes from the lap length.
