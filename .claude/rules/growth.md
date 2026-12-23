---
paths:
  - "src/lib/{affiliates,travelpayouts,partners,landing,seo,og,ogPaths,feeds,preseason,watchCountries,tickets,search}.ts"
  - "src/client/{country.js,partnerLinks.ts}"
  - "src/integrations/**"
  - "data/{partners,landingPages,preseason}.json"
  - "public/_redirects"
  - "scripts/indexnow.mjs"
  - "src/pages/*.astro"
  - "src/pages/legal/**"
---

## Landing pages, pre-season tracker, sponsor slots
- **Calendar landing pages** (`/{season}-{series}-calendar`): built for every season from `firstSeason` on that has rounds, for the series listed in `data/landingPages.json`. Permanent and self-canonical; rules in `src/lib/landing.ts`. A race start shows only when official (`raceStart()`: the `time` string's race clock equals `date` in Paris), else TBC. JSON-LD: `EventSeries` with one `SportsEvent` per round, `FAQPage` (answers computed from the calendar), breadcrumb. The season page links to it and back.
- **Pre-season tracker** (`/{season}-f1-testing-car-launches`): `data/preseason.json`, keyed by season. Only announced dates, each with `source`; a team's car launch stays TBC until the team names a date (add `launch`, `what`, `source`). Re-check `checked` when you update it. Also feeds `/ical/preseason.ics` and the share card `og/preseason/{season}.png`. Validated by `npm run check` (`preseason`).
- **Calendar export**: `CalendarSubscribe.astro` (Apple/iCal, Google, Outlook, .ics download; optional series checkboxes). URLs come from `src/lib/feeds.ts` (one series = `/ical/{slug}.ics`, several = `/api/ical?series=`).
- **Sponsor and partner slots**: `data/partners.json` (shape in `src/lib/partners.ts`). Empty = nothing rendered. `FoundingSponsor.astro` sits right below the header (home, landing pages, tracker); `PartnerLinks.astro` adds Where to watch / Tickets buttons in each upcoming home event row. Links are `rel="sponsored"` and marked "Partner". Before filling either, update section 6 of `src/pages/legal/privacy.astro`.

## Where to watch / visitor country
The broadcaster list on `/watch` and in each series' "How to Watch" block follows the **visitor's chosen country**, never the browser language (en-US used to put US broadcasters in front of English-speaking Europeans).

- `data/seriesContent.json` → `howToWatch` per series, keyed by ISO country code plus `global`. Only add a country an official source names (see `docs/watch-broadcasters-status.md`).
- `src/client/country.js` — choice stored in `localStorage['dord-country']` (a code, `'global'`, or `'default'` for "no thanks"). No value or `'default'` shows the **US** list; a country with no entry shows the series' `global` option. It fires `dord:country-change` so pages re-render.
- `src/components/CountryDialog.astro` — the popup (a native `<dialog>`), with the dropdown built from whichever country codes appear in the data. It opens on `/watch` on a first visit; series pages show a "Change country" button instead. Esc / clicking outside is "not now" and saves nothing.
- `src/pages/api/country.ts` — returns the country Cloudflare derives from the IP (`request.cf.country`), `private, no-store`. No GPS, nothing logged or stored.
- The wording of the popup is a promise to visitors and is mirrored in section 3 of `src/pages/legal/privacy.astro`. Change both together.

## Affiliate links
`src/lib/affiliates.ts` holds both networks' switches (Travelpayouts' programmes and link builder are in `src/lib/travelpayouts.ts`, which the browser imports too). All outbound partner links go through them, so the kill switches and the placement-tag convention (`track-{slug}-{brand}`, `event-{slug}-{brand}`) hold everywhere.

- **Travelpayouts** (`buildTpLink()`, `TP_PROGRAMS`): the Plan Your Trip card's tours, car hire, transfer and eSIM rows. **The HTML never holds a `tp.media` link**: `href` is the partner's own address plus `data-tp="{PROGRAM}"`, `data-tp-url` and `data-placement` (the sub_id), and `src/client/partnerLinks.ts` writes the tracking link when a person presses or clicks it. Links written into the page were followed by crawlers and counted as clicks. Marker 803849, project 598959. On by default; `PUBLIC_TRAVELPAYOUTS_ENABLED=false` (GitHub Actions variable) turns it off. Add a brand to `TP_PROGRAMS` only once it is "Available" for the Dord project in the Travelpayouts dashboard; its `p` and `campaign_id` come from a link made there (Tools → Links → Full link). Booking.com, GetYourGuide, Viator and DiscoverCars are locked until Travelpayouts reviews the site's traffic (it asks for three steady months), so the hotel row is a plain Booking.com link.
- **Awin** (`buildAwinLink()`): unused. The 2026 applications were declined and Motorsport Tickets, its only merchant here, stopped trading in July 2026: never link to it. Event pages list official sellers only (`src/lib/tickets.ts`).
- The separate Travelpayouts script in `BaseLayout.astro` loads only after cookie consent; it and the links are both described in section 6 of `src/pages/legal/privacy.astro`. Change them together.

## SEO (Bing Webmaster Tools)
- **Titles ≤ 60 characters.** Pass candidates, most to least descriptive, through `fitTitle()` in `src/lib/seo.ts`. Any new template needs it, embed pages included (`/embed/imsa` was 67 characters before). Bing reports "Title too long" per page.
- **Every `<img>` has an `alt`.** Content images get a description (flags use the full country name); decorative ones get `alt=""`. Never leave the attribute off.
- **IndexNow.** The key file `public/e59bb2976b0e6d32bc6852449ff33473.txt` proves ownership and is public by design. Don't rename or delete it: the same key is in `scripts/indexnow.mjs`. `deploy.yml` runs `npm run indexnow` after each deploy and sends only the pages whose built HTML changed (hashes are cached between runs in `.indexnow-hashes.json`, gitignored; a cold cache sends everything).
- Inbound links ("lacks links from high-quality domains") can't be fixed in code.

## Share images & icons
- **Home page card**: `renderHomeCard()` in `src/lib/og.ts` writes `og/home.jpg` in the same build step: the footer render (`assets/footer/loop--large.webp`) with "{season} MOTORSPORT CALENDAR" from `DEFAULT_CALENDAR_YEAR` and the OpenStreetMap credit, so it rolls over with the season.
- **Share cards** (`og:image` / X cards): `src/integrations/og.ts` writes one 1200×630 PNG per event, series, series season and track to `dist/client/og/…png` in an `astro:build:done` hook (~25–40 s, ~690 images). It runs in Node because the Cloudflare adapter prerenders pages inside workerd, where `sharp` and `fs` don't work — don't move it into a page route. Layout and colours: `src/lib/og.ts` (satori → sharp; series colours are read from the `.t-{slug}` / `.ev-{slug}` rules and `tokens.css`). Pages reference them with `ogPath()` from `src/lib/ogPaths.ts`.
- **Icons**: `npm run gen:icons` rebuilds favicons, apple-touch and PWA icons from `src/assets/dord-mark.png`.

## Redirects
`public/_redirects` holds every redirect: `/events`, legacy URLs, the `/ig` `/x` `/yd` short links, and 301s for trailing-slash URLs (Cloudflare's asset handler would otherwise send a 307). Don't add redirects to `astro.config.mjs`: Astro appends them to the same file, and Cloudflare rejects the deploy if a path appears twice.

## Global search
Search index is built at `/data/search.json` from tracks, series and every event. It is fetched lazily on first open. Trigger: click the 🔍 button in nav, or press `/`. Matching and ordering live in `src/lib/search.ts`: accents are ignored, every word must match, upcoming races come before past ones, and a race links to its event page.
