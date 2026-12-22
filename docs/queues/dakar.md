# Dakar Rally 2027: posts during the race

The brief for the runs that post the standings. The maker is `npm run social -- --dakar` (`scripts/social-dakar.mjs`, route in `data/dakar.json`).

## How the Dakar works

Each day is a stage: a timed run across open country, plus an untimed drive to the next camp. The times add up, and the lowest total after stage 12 wins. Bikes and cars are separate races on the same route. "Stage winner" is the day's fastest; "leader" is the lowest total so far. We post the overall standings, never the stage result under that name.

## When (Paris time)

| Post | Goes out |
|---|---|
| Opening reel | Fri 8 Jan, 19:00 |
| After stage 3 | Wed 13 Jan, evening (run at 21:00) |
| Halfway, after stage 6 | Sun 17 Jan, rest day (run at 11:00) |
| After stage 9 | Wed 20 Jan, evening (run at 21:00) |
| The winners, after stage 12 | Sun 24 Jan (run at 11:00) |

Each is the reel on Instagram and the image on X. It leaves Thursdays to the weekly preview.

## Each run

1. Work from `main` (`npm ci`). Yann approved on 2026-12-22 that the four standings posts go out without asking, for this rally only. In a cloud session, `export NODE_USE_ENV_PROXY=1` first so the voice and photos can download.
2. Look for news of a death or serious injury (competitor, spectator, crew) or a stopped or cancelled stage, since the last run. If there is any, post nothing, tell Yann, and wait for an answer. This also covers posts already in Buffer: say which are due.
3. Read the **overall** top three, cars (Ultimate/T1+) and bikes (RallyGP), after the stage, from two different websites. The official one is dakar.com; if it can't be reached, use two established news sites. Two sites repeating one agency report are one source. Copy each separately into `social/dakar/stage-N.json`: never fill one from the other.
4. Run `npm run social -- --dakar=stage-N.json`. If it refuses, the sources disagree, usually because one has a penalty the other lacks. Post nothing, and try once more: the next morning at 09:00 for an evening run, the same day at 19:00 for a morning run. If they still disagree, skip the post and tell Yann.
5. Look at the image and a few frames of the reel. Check names, places and gaps against the sources again.
6. Put both in Buffer (Instagram reel with the AI-generated label, X image with alt text), due 15 minutes later. Never add music.
7. Tell Yann in one line what went out, with the sources.

A penalty that changes a top three after the post: correct the X post with a reply only if Yann agrees, and get it right in the next one.
