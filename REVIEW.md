# Review rules

For whoever reviews a pull request here, usually Claude in a session that did not write it.

## Who merges
The files decide, not the author. A PR that touches two tiers takes the stricter one.

| Tier | What | Merge |
|---|---|---|
| Green | `data/` facts with a source link each, weekly articles, line-ups, docs, tests and checks | Claude, once `npm run check` and the Cloudflare build are green |
| Amber | Anything a visitor sees: `src/`, styles, copy, images | Yann, after seeing phone and desktop screenshots in the PR |
| Red | `workers/`, `src/pages/api/`, `db/`, `.github/`, `wrangler.toml`, `public/_redirects`, `src/pages/legal/`, partner links, new dependencies, this file, `CLAUDE.md` | Yann, after a review by a fresh session |

Claude never counts its own review as Yann's yes, and new commits after a yes need a new one.

## What to report
Bugs a visitor, a subscriber or a search engine would hit, with `file:line` and how to trigger them:

- a fact with no source, or that the source contradicts;
- a changed URL, canonical, title or redirect that wasn't the point of the PR;
- a page that breaks on a phone, in light mode, without JavaScript, or between seasons;
- an email or secret that could leak, input that isn't validated, a tracking link in the HTML;
- a claim in the PR ("tested", "no visual change") with no evidence behind it.

## What to skip
Formatting, naming taste, generated files, and anything `npm run check` already enforces. At most three nits. After three rounds on one PR, stop reviewing and question the approach.
