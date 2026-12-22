# Weekly social posts

One command makes the week's posts from the race calendar: a preview before the weekend, the results after it. No AI, no Figma, and nothing is added to the website.

## Each week

1. Be on `main` with the latest calendar (`git status`, then `git pull`).
2. Run `npm run social`.
3. Open the new folder in `social/`. It holds the images, two short videos and `captions.txt`, which says what to post where.
4. Change one line of each caption so it sounds like you, then schedule them.

| Post | When | Instagram | X |
|---|---|---|---|
| Results | Monday or Tuesday, once the weekly article is out | `results-reel.mp4` | `results.png` |
| Preview | Thursday | `preview-reel.mp4` | `preview.png`, `preview-times.png` |

The videos have no sound: add one from Instagram's library when you post.

For another week, give any day in it: `npm run social -- 2027-01-25`. For images only: `npm run social -- --no-video`

## What gets skipped

- **Results:** when last week has no results in the calendar.
- **Start times and the preview video:** when no race that week has an official start time. TBC times are never shown.

## Changing things

The cities, which series counts as biggest, the hashtags and the colours are in the SETTINGS block at the top of `scripts/social.mjs`. The words are at the end of the same file, under "The two posts".

The artwork comes from the Next Big Thing banners (`public/assets/next-big-thing/`), or the DORD blue when the week has none. The line under the title is that banner's `why` line in `data/nextBigThing.json`; on results it is the weekly article's headline.

## If something looks wrong

- **Wrong time or missing race:** fix it in `data/calendar.json` and run the command again. The posts only repeat the calendar.
- **"Cannot find package":** run `npm install` once.
- **No videos:** they need ffmpeg, a free program. Install it once with `brew install ffmpeg` (Mac) or `winget install ffmpeg` (Windows), then open a new terminal.
