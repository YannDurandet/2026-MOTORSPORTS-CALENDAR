---
name: verify
description: Check a change to the DORD site by opening the built pages in a browser and trying to break them. Use before shipping anything a visitor can see. Not for docs or data-only changes that no page renders differently.
---

1. `npm run check`, then `npm run build` (about 90 seconds, most of it share images).
2. `npm run verify`. It opens one page per template at phone and desktop size, in dark and light, and uses the search, theme switch and event panels. Add the pages you changed: `npm run verify -- /watch /tracks/monza`. After a change to a shared layout or `global.css`, also run `npm run verify -- --all` (every page, phone size, under two minutes).
   - Playwright missing: `npm i --no-save playwright && npx playwright install chromium`. Never add it to `package.json`.
3. **Look at the screenshots** in `.verify/` for each page you changed, phone first. The script can't see ugly: check overlap, cut-off text, contrast on photos, and anything that moved without being asked to.
4. Try to break what you changed: the longest title, an event with no time, a series between seasons, a slow tap twice, the back button, no JavaScript.
5. A change to `src/pages/api/` or `workers/` is not covered: `verify` serves the static half only. Test it with `npx wrangler dev`, and say so.
6. Report what you ran and what it showed. If something couldn't be tested, name it. If a bug got past `check` and `verify`, add a check for it to `scripts/verify.mjs` in the same PR.
