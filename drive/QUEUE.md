# DORD Drive job queue

For Mistral Vibe. Planned by Claude, 28 December 2026.

## Rules

- Before the first job: read `AGENTS.md`, then the "Handoff" section of `drive/README.md`.
- Work top to bottom. One job at a time: do the first unticked one, finish it, then start the next.
- Stay on branch `claude/project-thread-r8847t`. Never push, never merge.
- Boxes marked `[session 2]` belong to another session: skip them. Box M is the only place you bring in another branch's work.
- A job is done when what it asks works and `node drive/test.mjs` ends `ok`. It takes some minutes: let it finish.
- Fix what you broke. Never change, loosen, skip or delete an existing test. Adding tests is good.
- If you change `physics.js`, `cars.js` or a track: raise `BUILD` in `drive/public/js/telemetry.js`, run `node drive/tools/medals.mjs`, then `node drive/test.mjs`.
- When a job is done: keep the "Handoff" section of `drive/README.md` true, tick the box here, and commit the job, the README and this file together, as one commit per box.
- If a job fails twice: put the unfinished work away with `git stash push -u -m "queue job N failed" -- drive`, write two lines under the job saying why, mark it `[skipped]`, commit only this file, and go on.
- Never run `git reset --hard`, `git checkout -- .`, `git clean` or `git stash drop`. Other stashes are not yours to touch.
- Do what the job asks and stop. No polishing, no refactoring, no extra features.
- Don't change the car's handling, the tracks, the camera or the look of the game unless the job says so. Never shake the view.

## Jobs: round 2

Round 1 (rivals, pit stops, kart size, qualifying, 40 cars, bug hunt) is done and pushed at `5ca8a17`; its text is in git history.

Extra rules for this round:

- Don't raise `rev` on an existing track unless its lap changes: it throws away Yann's records and ghosts.
- A save from before your change (season, records, drawing, settings) must still load.
- Each box gets at least one test.

### [x] 1a. Yann's local kart track on the menu

Circuit de l'Europe, Sotteville-sous-le-Val, as a real track next to the others. Take the lap from OpenStreetMap (`highway=raceway` there) and build it the way the "Kart track" choice on the drawing board does (`draw.js`), with the map credit the other tracks show. Don't type coordinates from memory. Check the lap length and the running direction if the map says, and write both in the commit message. A rental kart should lap it in about 1:08.

If OpenStreetMap doesn't have the lap: add "Save to file" on the drawing board, ship an original stand-in kart track for now, and tell Yann to save their drawing into `drive/tracks/`.

### [x] 1b. Karting career

A new "Career" entry on the menu that goes up in stages. Build it on `season.js`; don't write a second points system.

1. Rental kart, the local kart track: a few short races, one of them wet.
2. Kart, the same track and DORD Ring: longer races, 10 laps or more, so pit stops count.
3. GT: oval, DORD Ring, London.
4. Formula: the city tracks.

Finish a stage in the top three to unlock the next. Rivals get harder each stage. Progress is saved, with "start over" (asking first). Qualifying works as in a season. Single races and seasons stay as they are.

### [x] R. Bug: the racing line isn't drawn at all

Yann says the racing line no longer shows. Yann tried Full, Braking only and Off: nothing is drawn in any of them, so it isn't the setting. Track, car and mode are unknown. It worked after round 1, box 0.

First reproduce it, in a browser if you can open one: default settings (Full), then Braking only, across a time trial, a race, qualifying, a drawn track and the kart track, and with `?fps`. Also check a setting saved by an older version (`dord-drive.line`). Look at the console for errors. Then fix the cause, not the symptom.

Check: add a test that fails without the fix. Say in the commit message what caused it. If you can't reproduce it, say what you tried and ask Yann which track, car and mode.

### [x] T. Time trial: a flying start

The car starts from rest just before the line, so the first lap is always thrown away. Yann wants the first lap to count.

- In time trial and the daily challenge, the car starts already rolling, a short way back, and crosses the line at about the speed a good lap carries over it. No handicap and no free gain. "Start again" does the same.
- Qualifying gets the same, in place of its standing run-up.
- The controls are live from the start: give a second to take them before the line, or a short countdown. Races are unchanged.
- Best laps and ghosts: a first lap now counts and must be comparable with a later one. Check what speed and line the pilot in `medals.mjs` laps from; regenerate medals only if it changes.

Check: in a test, the first lap of a time trial is within a few tenths of the second for a simulated driver, on the oval, Paris and the kart track.

### [x] K1. Kart tracks that look like kart tracks

Every kart track: Circuit de l'Europe (`sotteville`), drawn "Kart track" ones and those K2 adds.

- Tyre walls round the edge, with sponsors on them, and low concrete behind. Only the sponsors DORD, DRNDT and Vantage (`sponsors.js`). No invented ones, no other brands.
- No 3 m fences or catch grills, no big grandstands. A low pit building, a timing hut and a few small things are fine.
- The road, the lap and how the car hits a wall stay the same. Other tracks look exactly as before.

Check: screenshots from the driving seat on Circuit de l'Europe and a drawn kart track if you can open a browser; 60 fps with 40 karts.

### [x] K2. A few real kart tracks, hand-picked

Turn `tools/build-sotteville.mjs` into one tool that builds any kart track from a short list (name, place, OpenStreetMap ways), saving each outline in `drive/tracks/`. Then add these, in this order.

1. **South of Auckland: the go-kart track at Hampton Downs Motorsport Park** (https://www.hamptondowns.com/go-karts). The most important one: Yann wants to practise on it before going. Get the layout, the direction and the length right, and say in your report what you checked them against. It is the go-karts' own track, not the big car circuit next to it.
2. About 3 in Europe. Candidates: PF International (UK), Lonato (Italy), Genk (Belgium), Le Mans, Mariembourg.
3. About 3 in the US. Candidates: GoPro Motorplex (North Carolina), New Castle (Indiana), Orlando Kart Center, Adams (California).

For 2 and 3, compare the outlines first and pick ones that are clearly different from each other and from Circuit de l'Europe.

- Layouts come from real map data, OpenStreetMap first. If it is missing, broken or you can't tell which lap is the real one, skip the track and say why. Never invent or guess a layout. If Hampton Downs is the one that's missing, say so at the top of your report so Yann can draw it.
- Where the track publishes a lap length, compare it and write both down.
- "© OpenStreetMap contributors" stays visible, as on the other tracks.
- Kart tracks get their own group on the track screen. The usual season and daily challenge don't pick them up.

Check: every added track loads, and `sweep.mjs` gets a rental kart and a Kart round it.

### [parked] 2a. Real pit lanes: the system, on the oval and DORD Ring

Parked by Yann (pit lanes cancelled for now): the work is on branch `pit-lanes-parked`; this branch uses the old start-straight stop on every track. Known issue parked with it: on a short kart lane (Le Mans, 104 m) twelve cars stopping on one lap deadlock.

Today a stop is made by pulling to the side of the start straight. Replace that with a lane you drive: entry, speed limiter, a box per car, exit back onto the track, a wall between lane and track. Keep "box this lap" as the request; steering in is yours, and the limiter is automatic. Rivals use the lane too, queue rather than pile up, and can't hit a car in its box. DORD Ring already draws a lane (`ring.js`). The lap itself must not change.

Check: 40 rivals stop in one race and all finish; a stop still pays off in a 20-lap race.

### [parked] 2b. Real pit lanes on every other track

Parked with 2a on branch `pit-lanes-parked` (tools/pitlanes.mjs, and trace() in draw.js for drawn and kart tracks).

Same lane on every menu track, the kart track and drawn tracks. Where buildings or walls leave no room, keep the old side-of-the-road stop and list those tracks in your report. Never move the lap or put a lane through a building.

### [x] 3. Rivals with personalities

- The eight named rivals (FAB to LUN) each get a character: clean or dirty, calm or hot-headed, with one line about them shown on the grid before a race. Extras stay plain.
- Dirty ones dive later, leave you just a car's width and lean on you. Nobody swerves into you once alongside or brakes to block you.
- Grudges: contact between you and a rival is remembered through a season or career. A rival with a grudge fights you harder; clean racing lets it fade. Show who holds one.
- Don't change their pace. `quickOvalStart` and the `raceOn` limits still pass.

### [ ] 4. Ghosts: more to chase

Best, last and medal ghosts already exist per track, car and weather (`ghost.js`, `GHOSTS` in `main.js`). Extend that, don't replace it.

- Keep your three best laps and let all three run at once, each a different tint, with the gap to the one ahead.
- "Save ghost" to a small file and "Load ghost" to race someone else's. A loaded file is untrusted: check its size and shape, and that it matches the track and car, and refuse it with a clear message otherwise.

### [x] 5a. Nice: the lap

A street circuit on real roads, about 5 km, Monaco in spirit: Promenade des Anglais, Quai des États-Unis, round the castle hill to Port Lympia, back through Place Garibaldi and along Boulevard Jean Jaurès to Masséna and the Promenade. Build it like London (`tools/build-london.py`, `tracks/london.geojson`), from OpenStreetMap, keeping the map credit. If a street there is too narrow or not joined up, choose the nearest that works and say so.

Check: it passes the same tests as the other city tracks, and rivals in formula and truck finish it.

### [x] 5b. Nice: the look

Sea and pebble beach, palms, the pastel fronts of the old town, the white and blue of the Promenade, the port with boats, one or two landmarks drawn by hand (the Negresco dome, the hill). Original shapes, no logos. Keep 60 fps with 40 cars. Add it to the last career stage.

### [x] M. Bring the other sessions' work together

Done by Claude, 29 December: all five branches. Of the review, only the four must-fix findings are fixed.

Other sessions work on the local branches `mistral-nice`, `mistral-review`, `mistral-newyork`, `mistral-rio` and `mistral-cars`. A branch is ready when its latest commit is named "session N done". Take the ready ones, in that order. `mistral-cars` should also get a Junior formula car from session 6, with a new "session 6 done" after it. If a branch isn't ready, do the others first, then look again every 10 minutes for up to an hour; then go on and write here what was left out.

**Never `git merge` these branches.** Some were cut from `main`, which has no `drive/`, and start with a commit that copies the whole game in: merging that can bring old files back over newer work.

- Before each branch, check its worktree (`git worktree list`) for uncommitted or unfinished work. Take every commit on the branch, not only up to the first "session N done": some sessions got follow-up jobs. If one is still running, combine the rest and come back for it.
- Bring over only each session's own commits, by cherry-pick, oldest first. List them with `git log --reverse claude/project-thread-r8847t..<branch>` and leave out any commit that only copies the game in (such as `0c50429` on `mistral-cars`). Skip empty ones. If another commit copies the whole of `drive/` in as well as doing new work, apply only its own changes by hand.
- One branch at a time, from a clean tree. In conflicts keep both sides' work and never take an older version of a whole file. Then raise `BUILD`, regenerate `medals.json` with `medals.mjs`, run the tests, commit. A conflict you can't solve: `git cherry-pick --abort`. Tests still failing after two tries: `git revert` that branch's commits. Either way write here why, and go on.
- This is the only way work comes in: into `claude/project-thread-r8847t`, never into `main`, never push.
- Add the new city tracks to the last career stage.
- Map credit: Terrain Tiles heights in Europe come from EU-DEM and need the Copernicus line, worded as in `data/paris.json`. Check Eifel, Nice and every European kart track that uses those heights, and add it where it's missing.
- Eifel is in career stage 4 and a lap takes about 8:40: a career or season round there is one lap, whatever the usual number. Add a test.
- Then fix the findings in `drive/REVIEW-mistral.md`. These four are must-fix, one commit each, each with a test that fails without the fix (the old tests passed with all four in place):
  1. Qualifying soft-locks: the timesheet never leads to the race, and each extra lap re-grids the field.
  2. The career "Race" button is never enabled.
  3. The result screen scores a career round again every second, and the broken save is then thrown away.
  4. Rivals pit at every line crossing from their stop lap on.
- Then the other serious ones, the same way. Mark every finding fixed or left, with why.

### [ ] MC. Multi-class racing

Only after box M, so it builds on the combined code.

Three pairs on track together: Prototype with GT, Kart with Rental kart, Formula with a Junior formula (clearly slower than Formula, original shape; it also works alone like any car). Use the Junior formula session 6 built on `mistral-cars`, brought over in box M. Only if it isn't there, build it yourself (`BUILD` and medals rule) and say so.

- A race setup choice, "Multi-class", when your car is in a pair. You pick which of the two you drive. The faster class grids ahead.
- Positions, gaps, the tower and the result show your class and overall, with a colour per class. A season can be multi-class, with points per class.
- Each car has its own physics and pace (`race.js` gives every rival the player's car today). Rivals pass the other class cleanly: the slower car holds its line, the faster one goes round, nobody brakes dead or piles in. A car being lapped gives room.
- The racing line stays yours. Single-class races behave exactly as before. Works with pit stops and qualifying.

Check: a 10-lap, 40-car race of each pair, simulated: the faster class laps the slower, everyone finishes, nobody is put back on the road, and wall hits and spins stay near a single-class race. Put the figures in the commit message.

### [ ] 6. Check the lot

Run `node drive/tools/sweep.mjs` with the new tracks and cars, play each new menu path if you can open a browser, fix real bugs and update `drive/BUGS.md` with what only Yann can check.

## When the list is done

Stop. Say which boxes are ticked, which are skipped and why, and what Yann should try first.

## Other sessions (not session 1)

Sessions 2 to 6 run beside session 1, each in its own Vibe worktree. These rules replace the ones at the top where they differ:

- Work only in your own worktree and on its branch. Never edit, stage or run git in the main folder, never edit this file, never use `git stash`, never push or merge.
- To re-read your instructions, open the main folder's copy of this file (the one your prompt names): the copy in your worktree may be old.
- Start the game, if you need it, on your own port: `npx wrangler dev --config drive/wrangler.toml --port 8788` (session 2), `8790` (3), `8792` (4), `8794` (5) or `8796` (6).
- When finished, commit with the message "session N done" (your number) (an empty tree is no reason to skip it: put your notes in a file and commit that), then stop.

## Session 2: Nice

Do boxes 5a and 5b above, one commit each, with tests passing. Session 1 is changing other files at the same time, so keep your edits to shared files small: put the track and its look in new files (as `london.js` does), and leave `BUILD`, the career and the Handoff in `README.md` alone. Run `medals.mjs` if the tests need it. Note anything session 1 must know in `drive/NICE.md`.

## Session 3: deep review

Review everything in `drive/` as pull request 74 stands on your branch. Read only: change no code. Read `REVIEW.md` for what counts as a finding. Run the tests and `tools/sweep.mjs`, play it in a browser if you can, and go through what no one else has checked: rewind, truck, motorbike, night, podium, menu, gamepad and touch paths, rivals, curve editor, drawn and kart tracks, 40-car grids, career, qualifying, pit stops, saved data from older versions.

Write `drive/REVIEW-mistral.md`: real bugs only, worst first, each with `file:line`, how to trigger it and how sure you are. Commit it.

## Session 4: New York

A street circuit on real Manhattan roads, about 6 km: lower Manhattan, over the Manhattan Bridge into Brooklyn and back over the Brooklyn Bridge. Build it like London (`tools/build-london.py`, `tracks/london.geojson`) from OpenStreetMap, with the map credit. Then its look: brick and glass canyons, water towers, yellow cabs parked behind the walls, the bridges, the skyline. Original shapes, no logos. If a street won't join up, choose the nearest that works and say so.

Keep shared-file edits small, put the track and its look in new files, leave `BUILD`, the career and the README Handoff alone, run `medals.mjs` if the tests need it. Stay at 60 fps with 40 cars. Notes for session 1 go in `drive/NEWYORK.md`.

## Session 5: Rio de Janeiro

A street circuit on real roads, about 6 km: along Copacabana's Avenida Atlântica, through the tunnel to Botafogo and back. Sea and sand, the wave-pattern pavement, palms, Sugarloaf and the Christ statue on the skyline. Everything else (how to build it, what to leave alone) is as session 4 says. Notes go in `drive/RIO.md`.

## Session 6: new cars

Three new cars that drive clearly differently from the ones in `cars.js`: a rear-drive drift car that holds a slide, a 1930s Grand Prix car on skinny tyres, and an off-road buggy that barely minds grass and gravel. Original shapes, no real brands. Each works with the garage, the racing line, rivals, sound, medals and `sweep.mjs`, and has a test. One commit per car. Don't change any existing car. Leave `BUILD`, the career and the README Handoff alone; run `medals.mjs` for the tests. Notes go in `drive/CARS.md`.

## Session 7: second review, after everything is combined

Start only when box 6 above is ticked (box M too, or its note says which branches it left out). If not, say so and stop.

Session 1 is finished by then, so this one works in the main folder on `claude/project-thread-r8847t`, not in a worktree; the "Other sessions" rules above don't apply. Never push, never merge.

Review what was combined, as `REVIEW.md` says: run the tests and `sweep.mjs`, and play every menu path in a browser if you can: career through to a result, qualifying into a race, a 10-lap race with stops, a multi-class race, a time trial's first lap, every new track and car. Check the racing line shows. Write `drive/REVIEW-mistral-2.md`, worst first. Then fix the real bugs, one commit each with a test, and mark each one fixed or left.
