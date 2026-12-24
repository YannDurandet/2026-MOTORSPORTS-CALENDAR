---
paths:
  - "src/pages/{index,home-past}.astro"
  - "src/components/CalendarMonth.astro"
  - "src/lib/homeCalendar.ts"
  - "src/components/{EventRow,NextBigThing,Banner,Footer}.astro"
  - "src/client/{main,calendarDates,loopVideo}.js"
  - "src/styles/calendar.css"
  - "data/nextBigThing.json"
  - "public/assets/{banner,footer,next-big-thing}/**"
---

## Home calendar (Week Card / Event Row)
`src/components/EventRow.astro` + `src/styles/calendar.css` implement the Figma **Event Row** and **Week Card** components. Styles are scoped to `.cal-v2` (the calendar container) so shared `.card` / `.event` / `.tag` rules on other pages are unaffected. The calendar follows `DEFAULT_CALENDAR_YEAR`, not the visitor's clock: `index.astro` writes it as `data-season` on `#calendar-container`, and `main.js` files every earlier month under "View Past Events" and puts any later season behind the preview toggle (rules in `src/client/calendarDates.js`, tested by `npm run test:dates`). The "Not yet available for {season}" note above the filters is built by `seriesMissingSeason()` from the data (series that raced before the season and have no round in it): never edit it by hand. `main.js` depends on these hooks — keep them: `.card`, `.c-head` (text must end with the week's date range, it is parsed), `.event[data-series]` (filters), `.meta-time > .hl` (timezone conversion, including the time chip), `.ev-toggle` / `.ev-panel` (expand; main.js gives the toggle its `aria-label`, `aria-controls` and the panel its id), `data-ts` (live state). The page does not auto-scroll to the current week on load (the Next Big Thing banner is meant to be seen first); only a `#week-…` hash scrolls.

### HTML budget: 60 KB gzipped
`npm run build` fails when `index.html` is bigger (`scripts/check-home-size.mjs`). Two things keep it under:

- **Past months are not in the page.** `homeCalendar()` (`src/lib/homeCalendar.ts`) splits the calendar at build time: months wholly behind the build's clock are rendered to `/home-past` (`src/pages/home-past.astro`, a fragment), which `main.js` fetches once the page has loaded and puts under "View Past Events". Both pages render a month with `CalendarMonth.astro`. Anything that walks the calendar at start-up must also run on the fetched months (`loadPastMonths()`).
- **No repeated markup on event rows** that CSS or `main.js` can provide: a row is there ~550 times.

## The Next Big Thing banner (home)
`src/components/NextBigThing.astro`, the home page's header banner: while an event is near it replaces the DORD banner (`Banner.astro`, passed in as its `fallback` slot, which shows otherwise) and carries the DORD logo top-left. It shows the biggest event starting in the next 28 days, picked at build time (daily rebuild) from `data/nextBigThing.json`: `{ event: "{year}/{slug}", image, why, title? }`, one entry per big event. Date, venue, start time, map and flag come from the event in `calendar.json`, so nothing here changes when a time is published.

- **Backgrounds** are Yann's Figma frames. The Figma file is the only source (no PNG exports are kept in the repo or on his machine): he exports a frame when one changes, and it is converted to `public/assets/next-big-thing/{image}--large.webp` (1800×450) and `--mobile.webp` (900×450) with sharp (quality 78). The images carry no text or icon: the title, meta line, why-it-matters line, track map and flag are HTML on top. An event with no map (rally, `tbc.svg` venue) shows a large flag instead.
- `npm run check` (`next-big-thing`) fails when a pick names no event page or is missing an image.
- **Preview locally:** with `npm run dev` running, open `/?nbt={image}` (`/?nbt=roc`, `/?nbt=lasvegas`) to see any event's banner whatever the date. Dev server only; the built site ignores it.

## Header loop
`Banner.astro` (every page that uses it; on home only when no Next Big Thing is showing) plays a silent 10 s loop of cars on a city street behind the DORD logo. The render comes from Yann's DRNDT Studio NZ edition project. Files in `public/assets/banner/`: `loop--large` (1800×450) and `loop--small` (900×450, phones), each a `.webm`, an `.mp4` and a `.webp` first frame. The still is the LCP image; the video is fetched only after the page has loaded (`src/client/loopVideo.js`, shared with the footer), with the same Pause button and reduced-motion / data-saver / no-JS rules. In a new render, keep the middle calm (the logo and tagline cover roughly 30–70% of the height) and give the files new names: the service worker serves a cached `.webp` as it is. The city is drawn from OpenStreetMap, and the credit is the one in the footer's bottom bar: don't use the banner on a page without the footer.

## Footer loop
`Footer.astro`: flat `--footer-bg` with a silent, looping 3D render of DORD over Queen Street (5 s) along the bottom, the same in both themes. The render comes from Yann's DRNDT Studio NZ edition project. Files in `public/assets/footer/`: `loop--large` (1920×820) and `loop--small` (810×900, phones), each a `.webm`, an `.mp4` and a `.webp` poster; the frame sizes are also written in the component, and `--footer-bg` matches the sky at the top of the picture. The video is fetched only near the footer and played from a blob, because Cloudflare's static assets ignore range requests and Safari needs them. Without JS, with reduced motion or data saver on, only the poster shows. The Pause button is required (motion over five seconds). The city is drawn from OpenStreetMap: the credit is in the picture and, with its link, in the footer's bottom bar.
