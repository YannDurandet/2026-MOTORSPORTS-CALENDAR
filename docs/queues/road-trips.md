# Road trips: writing a blog article

One article = one Markdown file in `data/blog/{slug}.md`, live at `/blog/{slug}`.
Loader: `src/lib/blog.ts`; validator: `scripts/check-blog.mjs`. The first one,
`imola-mugello-monaco-2027.md`, is the model to copy.

## Steps

1. Pick a trip: `npm run trip:ideas`. Best: a big race plus a cheap one, the first
   race at least two months away, a region the blog hasn't covered lately. Chain pairs into three
   stops when the dates allow.
2. Check the dates on the series' own sites. A date still provisional is said so in the article.
3. Research, from official pages first (circuit, series, rail operator, museum):
   - the cheapest real ticket, with its price and what it includes;
   - which town to sleep in, and how to get to the track from it;
   - what to do on the days between, with closing days;
   - how to get from one stop to the next, with times;
   - a plan B when a race is sold out or very expensive.
4. Write until the reader could book the trip, then stop. Google has no preferred length and
   warns against writing to a word count; the first article came to about 1,400 words. Each one has:
   - a short opening that says why this trip, and what surprised us (the €100 way into Monaco);
   - a day-by-day table, and what to cut if you have less time;
   - per race: where to watch, how to get there, what to bring, one thing not to miss;
   - a cost table with a total, and what it leaves out;
   - what to book, in order.
   Plain, useful, honest: say when something is overpriced.
   Read what a "general admission" page really sells: resellers use the name for grandstand seats.
   Recommend the best town even when no partner link covers it. Never claim we have been
   there. A price carries the date it was checked; what couldn't be checked is said so or left out.
   Link official sellers only.
   Photos: two to four, from Wikimedia Commons, CC BY, CC0 or public domain only (no SA, NC or
   ND), 1200×675 WebP in `public/assets/blog/`. Copy the `<figure>` of the first article; the
   caption links the photo's page and names its author and licence. The photo must show the real place.
   Skip one whose EXIF names another copyright holder than the page does.
   Pick one for the previews (`image`, `imageCredit`) and save a 640 px wide copy as `{image}-640w.webp`.
5. Front matter: `title` (≤ 60, sounding like a Top Gear or Grand Tour episode: "The Italian Job"), `subtitle` (≤ 100), `description` (≤ 160), `published`, `image`, `imageCredit`,
   `stops` (in date order: `event`, `name`, `stay`, `stayNote`, `ticket`, `ticketUrl`, optional `label` and `via`) and `sources`.
   Dates, venues, the route map, the share image and the link from each event page are automatic.
   `via` draws the way from the previous stop: a list of `{ at: [lat, lng] }` points along the
   real train line or road, with `town` for a named dot. Put points a few km inland on a coast,
   then look at the map: the line must not cross the sea unless a ferry does.
6. `npm run check`, then a PR for Yann to read.

When a price or date changes, edit the file and set `updated`. Never rename a live file.

The `##` headings become the chapter list beside the text: keep them short.

## Log

- 2026-12-22: `imola-mugello-monaco-2027`, written by hand as the first article.

## The reel

`npm run social -- --article` turns the newest article into an Instagram reel and an image for X (`docs/social-posts.md`). It works without help, but write its three lines while you are at it, in the front matter: `reel:` with `hook` (say the title), `story` and `list` (name every stop, in order, as in its `name`). Short sentences that sound like a Top Gear or Grand Tour episode, and only facts that are in the article.
