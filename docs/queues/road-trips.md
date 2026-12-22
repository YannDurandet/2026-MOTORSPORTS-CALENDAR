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
4. Write 500 to 800 words. Plain, useful, honest: say when something is overpriced.
   Recommend the best town even when no partner link covers it. Never claim we have been
   there. A price carries the date it was checked; what couldn't be checked is said so or left out.
   Link official sellers only.
5. Front matter: `title` (≤ 60), `subtitle` (≤ 100), `description` (≤ 160), `published`,
   `stops` (in date order: `event`, `name`, `stay`, `stayNote`, `ticket`, `ticketUrl`) and `sources`.
   Dates, venues, the route map, the share image and the link from each event page are automatic.
6. `npm run check`, then a PR for Yann to read.

When a price or date changes, edit the file and set `updated`. Never rename a live file.

## Log

- 2026-12-22: `imola-mugello-monaco-2027`, written by hand as the first article.
