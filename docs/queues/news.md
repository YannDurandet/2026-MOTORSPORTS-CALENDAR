# Daily news check: posts about big motorsport news

The brief for the scheduled run. Most days it finds nothing and says nothing. A couple of times a month it makes a post and asks Yann before anything goes out. Keep each run cheap.

## What counts

News that gives people a reason to watch a race, or changes the calendar:

- a star driver joining a race or series they aren't known for (Verstappen at the Rolex 24);
- a huge driver switch;
- a big race moved, cancelled or added.

Only news that is official, or confirmed by two established outlets doing their own reporting. No rumours, no "sources say". Ordinary signings, liveries, car launches, penalties, rule changes and business news don't count. If you have to argue that it is big, it isn't.

Already covered elsewhere, so skip: race results (Monday article and results post), line-up tables (Thursday check), Dakar standings (its own runs), and anything already in the record below or already in a planned Buffer post.

**A death or serious injury:** make no post. Tell Yann, and say which posts in Buffer are due that it touches.

## Each run

1. Read the record: project memory `/channel_private/news-posts.md` (what has been covered already).
2. Two or three quick web searches for the last two days (F1, then MotoGP, endurance, IndyCar, rally, Formula E). Open a page only to confirm a candidate.
3. Nothing that counts: stop. Send nothing, write nothing, don't install anything.

## When something counts

1. Confirm it (see above) and keep the links.
2. Check DORD's own data. If the news makes it wrong (a moved or cancelled race, a changed entry), say so in the same message as the post. Don't change the data without being asked.
3. Set up: latest `main` (if `scripts/social-news.mjs` isn't there yet, check out `claude/project-thread-gxk82a`), `npm ci`, `export NODE_USE_ENV_PROXY=1`.
4. Write `social/news/{slug}.json` (shape at the top of `scripts/social-news.mjs`). The angle is what it means and when to watch, so it still works a day late. `event` is the race to watch. Leave it out if there is none, or if the race was moved or cancelled and the calendar still shows the old date.
5. `npm run social -- --news=social/news/{slug}.json`. For a photo: the same command with `"--find-photos=your words"`, then again with `--photo=N`. Public domain, CC0 or CC BY only, credit in the caption.
6. Look at the image and a few frames of the video. Check every name and date against the sources.
7. Copy the output to the project files, `social-posts/{date}-{slug}/`, and show Yann: the video, the image, the captions, the sources, and when you would post it. Ask for a yes.
8. Add a line to the record.

## After Yann's yes

Never before. Check the news is still true, then put it in Buffer: the reel on Instagram with the AI-generated label, the image on X with its alt text. Organization `6b29e56ee04ab7aee38d9de8`, Instagram `6b29e72a01be4a856ca8fd2d`, X `6b29e74e01be4a856ca8fe18`. Post within the hour unless Yann says otherwise. Look at what is scheduled first: don't land on top of a planned post, and each channel holds 10 scheduled posts on the free plan. Never add music. Update the record.
