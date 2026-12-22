# Weekly social posts

One command makes the week's posts from the race calendar: a preview before the weekend, the results after it. No AI, no Figma, and nothing is added to the website.

## Each week

1. Be on `main` with the latest calendar (`git status`, then `git pull`).
2. Look for a photo of the week's big race (this can take a minute or two):

```
npm run social -- --find-photos
```

3. Open `preview-choices.jpg` in the new folder in `social/`. If one is good, make the posts with its number:

```
npm run social -- --photo=3
```

   If none is, make them with a gradient instead:

```
npm run social
```

4. Check the images, `captions.txt` and the video, with the sound on. Change one line of each caption so it sounds like you.
5. Schedule both in Buffer, with automatic publishing. For the video, turn on Buffer's "AI-Generated" switch, because the voice is computer-made. Nothing goes in Buffer before you have looked at it.
6. Once the Instagram post is live, add a song to it in the Instagram app. The videos carry a voice and nothing else: never put music in the file. Keep the song low so the voice stays clear.

| Post | When | Instagram | X |
|---|---|---|---|
| Results | Monday or Tuesday, once the weekly article is out | `results-reel.mp4` | `results.png` |
| Preview | Thursday | `preview-reel.mp4` | `preview.png`, `preview-times.png` |

For another week, give any day in it: `npm run social -- 2027-01-25`. For images only: `npm run social -- --no-video`

## When a blog article goes live

```
npm run social -- --article
```

That makes the posts for the newest article in `data/blog/`, in `social/blog-{slug}/`. For another one, add its file name: `npm run social -- --article=imola-mugello-monaco-2027`. Schedule them only once the article is on the site, so the link works.

- `article-reel.mp4` (Instagram): the title, one line about the trip, the route drawing itself from race to race, then the address.
- `article.png` (X): the route map, the title and the races with their dates.
- `captions.txt`: both captions, with the credit of the article's photos.

Everything comes from the article's file and the calendar: the stops, the route, the dates, where to sleep, the photos. Photos from Wikimedia Commons are fetched in a larger size and saved in the folder as `photo-1.jpg`, `photo-2.jpg`: to use another, replace the file, and its credit in the caption. The voice reads the title, the subtitle, the description and the stops. To give it better lines, add any of these to the article's front matter, and name every stop in `list`, because the map waits for the names:

```
reel:
  hook: "This is the Italian Job. Three races in seventeen days, nearly all of it by train."
  story: "Ducati and Ferrari in between, and Monaco qualifying from a hillside, for a hundred euros."
  list: "First, GT cars at Imola. Then MotoGP at Mugello. And last, Formula 1 in Monaco."
```

The weekly results article needs no post of its own: the results post already links to it.

## The Dakar Rally (January)

```
npm run social -- --dakar
```

makes the opening posts in `social/dakar/`: what the Dakar is, with the route drawing itself. The route, dates and words are in `data/dakar.json`.

```
npm run social -- --dakar=stage-6.json
```

makes the overall top three, cars and bikes, after that stage. The file says what two different websites give, each copied separately (the shape is at the top of `scripts/social-dakar.mjs`). If they disagree on a name, a place or a gap, nothing is made and it says why. When to post and the safety rules: `docs/queues/dakar.md`.

## A long race, explained

```
npm run social -- --race=rolex24
```

makes one reel about a big endurance race in `social/race-rolex24/`: a hook over photos, cars of every class lapping the track with one driver picked out, the clock running through the night, and the start times. The words, the classes, the driver, sunset and sunrise, the photos and the day to post it are in `data/raceReels.json`; the drawing is in `scripts/social-lap.mjs`. The speeds of the cars are for the eye, not to scale.

Before posting, check that the driver is still on the entry list. For another race or another year, add an entry to the file.

## A piece of news

For news worth a post (a star driver joining a race, a big race moved), write a small file, say `verstappen.json`:

```
{ "headline": "Max Verstappen is doing a 24 hour race",
  "story": "He shares a Mercedes in GTD Pro, one of four classes on track at once.",
  "event": "2027/imsa-rolex-24-at-daytona",
  "sources": ["https://www.nascar.com/…"] }
```

```
npm run social -- --news=verstappen.json
```

makes `news-reel.mp4`, `news.png` and `captions.txt` in `social/news-verstappen/`. `event` is the end of the race's page address; its date and start time come from the calendar, and a TBC time is left off. Leave `event` out when there is no race to point at. Photos work as above: add `"--find-photos=your words"`, then `--photo=N`. The daily check that does this by itself, and asks first: `docs/queues/news.md`.

## What gets skipped

- **Results:** when last week has no results in the calendar.
- **Start times and the preview video:** when no race that week has an official start time. TBC times are never shown.

## Changing things

The cities, which series counts as biggest, the hashtags and the colours are in the SETTINGS block at the top of `scripts/social.mjs`. The words are at the end of the same file, under "The two posts".

The line under the title is the Next Big Thing banner's `why` line in `data/nextBigThing.json`; on results it is the weekly article's headline.

## The voice

A computer voice reads over each video, and everything on screen moves with it: the question over a spinning clock, one line about the race, the times (or the winners), then the address. The program is Kokoro: free, business use included, and it runs on your own computer. The first video downloads it (about 700 MB, into `social/.voice`), which takes a few minutes; after that it works offline.

- **Different words:** in the week's folder, make a `preview-voice.txt` (or `results-voice.txt`) with four lines (the question, the line about the race, the times or winners, the address) and run the command again. Leave the second one out if there is nothing to say about the race. The words it used are printed each time. Check the times in your own lines: they don't follow the calendar. Write `dord dot racing` for the address: it is spelled out, D-O-R-D.
- **A name said wrong:** add it to `SAY` at the top of `scripts/social-voice.mjs`, spelled the way it sounds.
- **Another voice:** add `--voice=af_heart` (American woman), `--voice=am_michael` (American man) or `--voice=bm_george` (British man). The usual one is `VOICE` in the SETTINGS block of `scripts/social.mjs`.
- **No voice:** add `--no-voice`.

## The video

The moves are in `scripts/social-video.mjs` and are the same every week; only the words, times, track map and picture change. The question is on screen from the first frame, because that frame is also the cover. A video takes about a minute to make. The cities that fly past at the end are `FLYBY` in the SETTINGS block of `scripts/social.mjs`.

## Backgrounds

Behind each post, the first of these that exists:

1. **The photo** you picked for that week (below).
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

### Photos

`--find-photos` searches Wikimedia Commons and only shows photos anyone may use and edit, business included: public domain, CC0 and CC BY.

- **Nothing good?** Search with your own words: `npm run social -- "--find-photos=formula e car"`
- **For the results post**, add `--results` to both commands.
- **The car is cut off?** Add `--keep=top` or `--keep=bottom` next to `--photo=3`.
- **Back to a gradient?** Delete `preview-photo.jpg` from the week's folder and run the command again.

The credit goes at the end of both captions, never on the image. Keep that line: the licence asks for it.

A photo from anywhere else works too. Save it in the week's folder as `preview-photo.jpg`, with a `preview-photo.txt` next to it: line 1 is the credit (`Jane Doe, CC BY 2.0`), line 2 the link to the original. Leave out licences with NC (no commercial use), ND (no edits) or SA (your post would have to carry the same licence). Official F1, team and agency photos are not free to use.

## If something looks wrong

- **Wrong time or missing race:** fix it in `data/calendar.json` and run the command again. The posts only repeat the calendar.
- **"Cannot find package":** run `npm install` once.
- **"Wikimedia Commons is busy":** wait a few minutes and run it again.
- **"The voice could not be downloaded":** check the connection and run it again, or add `--no-voice`.
- **No videos:** they need ffmpeg, a free program. Install it once with `brew install ffmpeg` (Mac) or `winget install ffmpeg` (Windows), then open a new terminal.
