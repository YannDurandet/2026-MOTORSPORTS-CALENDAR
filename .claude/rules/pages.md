---
paths:
  - "src/pages/**"
---

## Pages
| Route | File | Notes |
|---|---|---|
| `/` | `src/pages/index.astro` | Main calendar |
| `/home-past` | `src/pages/home-past.astro` | Not a page: the home calendar's past months, fetched by `main.js`. `noindex`, out of the sitemap |
| `/series` | `src/pages/series/index.astro` | Series grid |
| `/series/[slug]` | `src/pages/series/[slug].astro` | Series hub: teams, standings, how to watch, and the calendar of the season that series is in (chosen per series, see "Series pages and seasons") |
| `/series/[slug]/[year]` | `src/pages/series/[slug]/[year].astro` | One season of a series, permanent: `/series/f1/2027`, `/series/imsa/2026`. One page per season that has rounds |
| `/[season]-[series]-calendar` | `src/pages/[season]-[series]-calendar.astro` | Search landing pages: `/2027-f1-calendar`, `/2027-motogp-calendar`, `/2027-wec-calendar` (see "Landing pages") |
| `/[season]-f1-testing-car-launches` | `src/pages/[season]-f1-testing-car-launches.astro` | Winter tracker: tests, launches, F1 car launches (see "Landing pages") |
| `/events/[year]` | `src/pages/events/[year]/index.astro` | Every event of a season, by month. A search landing page (Bing's most-clicked): keep its URL, title and H1 |
| `/events/[year]/[slug]` | `src/pages/events/[year]/[slug].astro` | Event page |
| `/tracks` | `src/pages/tracks/index.astro` | World map of every track (`WorldMap.astro`, see "World map"), then the track browser (continent + type filter). `/map` redirects here |
| `/tracks/[slug]` | `src/pages/tracks/[slug].astro` | Track detail |
| `/venue-map/[slug].json` | `src/pages/venue-map/[slug].json.ts` | Laps of a venue OSM maps, for the world map |
| `/data/series.json` | `src/pages/data/series.json.ts` | Race dates for countdowns |
| `/data/search.json` | `src/pages/data/search.json.ts` | Search index (tracks, series and events) |
| `/data/calendar.json`, `/data/tracks.json` | `src/pages/data/*.json.ts` | The data files as served; the newsletter worker reads them |
| `/api/timezone` | `src/pages/api/timezone.ts` | Subscriber picks the zone for the schedule email |
| `/data/recap.json` | `src/pages/data/recap.json.ts` | Latest weekly article; the Tuesday results email reads it |
| `/watch` | `src/pages/watch.astro` | This weekend's sessions and broadcasters (visitor's country) |
| `/results` | `src/pages/results.astro` | The latest weekend wraps, then winners by month |
| `/results/[season]/week-[n]` | `src/pages/results/[season]/[week].astro` | Weekly results article ("Weekend wrap"), one per file in `data/recaps/`. Permanent |
| `/blog` | `src/pages/blog/index.astro` | Road trips and the latest weekend wraps, as big picture previews (`PostCard.astro`; the home page shows the latest road trip under the newsletter banner) |
| `/blog/[slug]` | `src/pages/blog/[slug].astro` | One article, from `data/blog/{slug}.md`. Permanent: never rename a file once it is live. Articles and weekend wraps share the `.reading` layout: centred text, `Chapters.astro` in the left margin |
| `/newsletter`, `/newsletter/thank-you` | `src/pages/newsletter.astro`, `src/pages/newsletter/thank-you.astro` | Sign-up |
| `/legal/privacy`, `/legal/tos` | `src/pages/legal/*.astro` | Privacy policy, terms |
| `/embed/[series]` | `src/pages/embed/[series].astro` | Calendar widget other sites frame (own styles, `?theme=light`, `?limit=`) |
| `/ical/[series].ics` | `src/pages/ical/[series].ics.ts` | Calendar feeds, one per series plus `all` |
| `/track-svg/[file].svg` | `src/pages/track-svg/[file].svg.ts` | Cleaned maps the `/tracks` grid loads as `<img>` |
| `/api/*` | `src/pages/api/*.ts` | On-demand: `subscribe`, `confirm`, `unsubscribe`, `country`, `ical` (personal feed) |
| `/ig`, `/x`, `/yd` | `public/_redirects` | Short links that redirect to `/` with UTM tags |
