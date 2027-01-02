# Weekly recap: the Monday run

The scheduled task runs this every Monday at 18:00 Pacific/Auckland (after US
Sunday races, before Tuesday's 08:00 UTC results email). It writes the weekly results
article (`/results/{season}/week-{n}`) and merges it. Data rules:
`src/lib/recaps.ts`; validator: `scripts/check-recaps.mjs`.

## Steps

1. Start from the latest `main` on a new branch `claude/weekly-recap-{season}-w{n}`, then `npm ci`.
2. `npm run -s recap:brief > /tmp/brief.json`. It picks the latest finished week
   (every event started 4 h ago or more) that has no article yet.
   - It prints `null`: there is nothing to write this week. Stop: no branch, no PR.
   - It lists missing results on stderr: fill those first, for that week's events
     only (`npm run -s results:brief`, keep that week's entries, fill them from
     official sources, `npm run results:apply <file>`, then `npm run gen:series`).
     Run the brief again.
3. For each event, research and fill:
   - `podium`: P1–P3 as the official classification gives them. P1 must be the
     calendar's winner. Crews (WEC, IMSA, GT): `"Name / Name / Name"`. Rally: driver only.
     Multi-race weekends: the main race, or leave `podium` out.
     With several `race_label` results (the Dakar's cars, bikes, trucks), set `podiumLabel` to
     the one the podium is for.
   - `short`: one or two sentences, 300 characters at most, for the Tuesday results email
     (`workers/newsletterIssues.ts`): who won, how, and what it changed. Only facts the `story` has.
   - `story`: 150 to 250 words in three or four short paragraphs (separate them with `\n\n`),
     facts only: how the race was won, the key moment,
     the championship consequence (title decided, new leader), and what happened behind the podium.
     Read at least two reports; where they disagree on a detail, leave it out. If a small event has
     too little coverage for that, write less rather than pad. No invented quotes,
     no speculation, no hype words.
   - `sources`: the https pages the facts came from. Official first (the series'
     site, fia.com, the organiser), then established press.
   - Spell names as `calendar.json` and `data/standings.json` already do.
   - An event that started in an earlier week and has only now finished (the Dakar) isn't in
     the brief. Fill its results, then add its item by hand with `"week"` set to the week it
     is filed under in the calendar.
4. `headline`: one line, under 90 characters, leading with the week's biggest story.
   `intro`: one or two sentences tying the week together.
   Order `items` by interest: F1, MotoGP, WEC/IMSA/Le Mans, IndyCar/NASCAR, then the rest.
5. Delete every `_` key, save as `data/recaps/{season}/week-{n}.json`, run `npm run check`.
6. Commit (`Weekend wrap: week {n}, {season}`), push, open the PR, then merge it
   (squash) with `gh api -X PUT repos/YannDurandet/2026-MOTORSPORTS-CALENDAR/pulls/{n}/merge -f merge_method=squash`.
   Merging to `main` deploys the site.
   If `npm run check` still fails after two attempts at a fix, leave the PR open
   and report why instead of merging.

## Run log

Newest first; one line per run: date, week, PR, anything odd.

- 2026-12-16: week 49 of 2026 written by hand as the first article (Abu Dhabi GP, Euro RX Jakarta).
