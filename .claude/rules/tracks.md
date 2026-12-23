---
paths:
  - "data/tracks.json"
  - "data/trackTiming.json"
  - "public/assets/tracks/**"
  - "src/pages/tracks/**"
  - "src/lib/track*.ts"
---

## Track object shape
```json
{
  "slug": "silverstone",
  "name": "Silverstone Circuit",
  "city": "Silverstone",
  "country": "UK",
  "continent": "europe",
  "browserSvg": "silverstone.svg",
  "calendarSvgs": ["silverstone.svg"],
  "bio": "...",
  "type": "permanent",
  "direction": "clockwise",
  "length": 5.891,
  "turns": 18,
  "lapRecord": { "time": "1:27.097", "driver": "Max Verstappen", "series": "F1", "year": 2020 },
  "website": "https://www.silverstone.co.uk",
  "logistics": {
    "nearest_airport": "BHX - Birmingham Airport",
    "transport": "Rail to Milton Keynes Central, then the official Silverstone shuttle bus…",
    "accommodation_hub": "Milton Keynes — the shuttle hub with the most hotel stock…",
    "travel_tip": "Book the Silverstone Bus from Milton Keynes Central with your ticket…",
    "affiliate_hooks": ["Hotels in Milton Keynes", "Hotels near Silverstone", "Birmingham car rental"]
  }
}
```

`type` values: `"permanent"` | `"street"` | `"oval"` | `"mixed"`

### Layouts: specs live on the layout
A track with a `layouts` array carries `length`, `turns`, `lapRecord` and `fia` on **each layout** (optionally `direction` / `type` when they differ from the track's). The track page swaps the whole specs panel when the visitor picks a layout, and an event page uses the layout its calendar SVG draws (`layoutOfSvg()` in `src/lib/trackSpecs.ts`, shared by both pages). Rules `npm run check` enforces:

- every layout states `length`, `turns` and `lapRecord` itself; use `null` when no reliable figure exists (the page hides that cell) rather than leaving the key off, so a layout can never show another layout's numbers;
- exactly one layout draws `browserSvg` (the default: the page opens on it), and the track's own `length` / `turns` / `lapRecord` mirror it, since other pages read those;
- `lapRecord` is `{ time: "m:ss.mmm", driver, series, year }`. Give the record of the layout as it is today (Brands Hatch's 1986 F1 lap is on the old layout), with the record's own series (`Formula E`, `MotoGP`, `WorldSBK`).

### `fia`
`{ "grade": "1", "pole": "Left" }` from the FIA's list of licensed circuits (`agent-tasks/reference documents/circuits_fia20260331_0.pdf`, local only: not in git; updated 2026-03-31). Optional: a track the FIA doesn't list has none, and nothing is made up for it. Rendered by the FIA Grade and Pole Position cells in the specs grid of `/tracks/[slug]`.

- **A grade belongs to a layout.** A single-layout track carries `fia` on the track; a track with `layouts` carries it on each layout the FIA lists (Silverstone GP is Grade 1, the National loop Grade 2), and the page swaps the cell with the layout buttons. `npm run check` rejects `fia` on a track that has layouts.
- `grade` is one of `1 2 3 3E 3R 4 6A 6R 6RW FE`. `pole` is `Left` or `Right` and is **omitted** when the FIA gives none (Arlington, The Bend, Lousada).
- The cross-check of the whole FIA list against `tracks.json` and the SVGs lives in the last section of `docs/track-map-status.md` (see Status docs). Licence expiry dates are deliberately not stored.

### `logistics`
Present on all 139 tracks. Rendered by `src/components/GettingThereCard.astro` in the right column of `/tracks/[slug]`. Rules when editing:

- `nearest_airport` — always `"IATA - Full Name"`. The three-letter code is parsed on display; keep the ` - ` separator.
- `accommodation_hub` — where fans should actually book, which is often **not** the venue city (Haarlem for Zandvoort, Milton Keynes for Silverstone). This field feeds the hotel affiliate link via `accommodationQuery()`, so lead with the place name and put the reasoning after an em dash.
- `travel_tip` — one actionable, non-obvious tip. Not marketing copy.
- `affiliate_hooks` — exactly 3 search keywords. Rendered as non-clickable chips.

## SVG naming convention
| Pattern | Use |
|---|---|
| `{venue}.svg` | Generic / single-series |
| `{venue}-motogp.svg` | MotoGP uses a different layout |
| `{venue}-fe.svg` | Formula E street overlay |
| `{venue}-wsbk.svg` | WSBK-specific layout |
| `{venue}-oval.svg` | Superspeedway oval |
| `{venue}-road.svg` | Road course at an oval venue |
| `{venue}-f1.svg` | F1-specific when MotoGP also uses the venue |
| `{location}-wrc.svg` | WRC / ERC national flag |

All SVGs live in `public/assets/tracks/maps/`.

## Adding new SVG track maps
When the user says they added new SVGs, do ALL of the following — do not skip any step:

### 1. Set `browserSvg` in `data/tracks.json`
`browserSvg` is the SVG shown in the track browser grid and on the track detail page hero. It must be set explicitly — it is **not** inferred from `calendarSvgs`.

For each new SVG, find the matching track by slug and add/update `browserSvg`:
```json
"browserSvg": "silverstone.svg"
```

- If a venue has multiple layouts (e.g. `daytona-oval.svg` + `daytona-road.svg`), pick the primary one for `browserSvg` (usually the most-used layout). The others only need to appear in `calendarSvgs` or `layouts[].calendarSvgs`.
- WRC/ERC flag SVGs (`*-wrc.svg`) have no track entry — skip them.
- `tbc.svg` / `tbd.svg` are placeholder infographics — skip them.

### 2. Verify `calendarSvgs` references in `data/tracks.json`
Check that every SVG filename referenced in `calendarSvgs` (or `layouts[].calendarSvgs`) for that track matches the actual file on disk. Filenames are case-sensitive.

### 3. Regenerate `docs/track-map-status.md`
Run `npm run gen:map-status`. The file is generated from the SVGs on disk, `tracks.json` and `calendar.json`: it sorts each file into its section (calendarSvg-only variants included), recounts the **Summary** and sets the date. Don't edit counts or lists by hand: `npm run check` regenerates the file and fails when the committed copy differs.
- To annotate a file (the "— Indy Circuit" style suffix), edit its entry in `docs/track-map-status.md`, then run the command again: annotations and the **Naming Convention** section are carried over.

### 4. Sanity-check SVG renders
The browser grid (`tracks/index.astro`) and track detail page (`tracks/[slug].astro`) both inline SVGs via `import.meta.glob` at build time. If `browserSvg` points to a file that doesn't exist on disk, the card silently falls back to the placeholder — no build error. So always confirm the filename in `tracks.json` exactly matches what's on disk.

## Multi-layout tracks
Some venues use multiple SVG files for different series (e.g. Daytona, Barcelona, Red Bull Ring). These have a `layouts` array:
```json
"layouts": [
  { "id": "oval", "label": "Oval (NASCAR)", "calendarSvgs": ["daytona-oval.svg"] },
  { "id": "road", "label": "Road Course (IMSA)", "calendarSvgs": ["daytona-road.svg"] }
]
```
The hover-dim JS in the browser and detail page reads `<g id="layout-{id}">` groups inside the SVG to highlight the active layout.
