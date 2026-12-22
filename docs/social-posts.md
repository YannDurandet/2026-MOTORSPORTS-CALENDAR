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

The line under the title is the Next Big Thing banner's `why` line in `data/nextBigThing.json`; on results it is the weekly article's headline.

## Backgrounds

Behind each post, the first of these that exists:

1. **Your photo**, if you add one for that week (below).
2. **The race's Next Big Thing banner** (`public/assets/next-big-thing/`).
3. **A gradient drawn by code** in the same style. Each race always gets the same one.

See every gradient on one sheet, saved as `social/gradients.png`:

```
npm run social -- --gradients
```

Pick one yourself for the week:

```
npm run social -- --gradient=neon
```

To add a new one, add a line of four colours to `PALETTES` in `scripts/social-gradients.mjs`.

### Using a photo

1. Run the command once, so the week's folder exists.
2. Put the photo in it as `preview-photo.jpg` (or `results-photo.jpg`), at least 1500 pixels wide. Crop it wide first (about twice as wide as tall), with the car in the lower half.
3. Next to it, make `preview-photo.txt` (or `results-photo.txt`): line 1 is the credit, such as `Jane Doe, CC BY 2.0`; line 2 is the link to the original.
4. Run the command again.

The credit is printed small on the post, and the caption gets the full version with the link. Without a credit the command stops.

Use photos you took, or ones marked public domain, CC0 or CC BY. Leave out NC (no commercial use), ND (no edits) and SA (your post would have to carry the same licence). Official F1, team and agency photos are not free to use.

## If something looks wrong

- **Wrong time or missing race:** fix it in `data/calendar.json` and run the command again. The posts only repeat the calendar.
- **"Cannot find package":** run `npm install` once.
- **No videos:** they need ffmpeg, a free program. Install it once with `brew install ffmpeg` (Mac) or `winget install ffmpeg` (Windows), then open a new terminal.
