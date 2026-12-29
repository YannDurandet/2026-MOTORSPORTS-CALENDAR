# DORD Drive job queue

For Mistral Vibe. Planned by Claude, 28 December 2026.

## Rules

- Before the first job: read `AGENTS.md`, then the "Handoff" section of `drive/README.md`.
- Work top to bottom. One job at a time: do the first unticked one, finish it, then start the next.
- Stay on branch `claude/project-thread-r8847t`. Never push, never merge.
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

### [ ] 1b. Karting career

A new "Career" entry on the menu that goes up in stages. Build it on `season.js`; don't write a second points system.

1. Rental kart, the local kart track: a few short races, one of them wet.
2. Kart, the same track and DORD Ring: longer races, 10 laps or more, so pit stops count.
3. GT: oval, DORD Ring, London.
4. Formula: the city tracks.

Finish a stage in the top three to unlock the next. Rivals get harder each stage. Progress is saved, with "start over" (asking first). Qualifying works as in a season. Single races and seasons stay as they are.

### [ ] 2a. Real pit lanes: the system, on the oval and DORD Ring

Today a stop is made by pulling to the side of the start straight. Replace that with a lane you drive: entry, speed limiter, a box per car, exit back onto the track, a wall between lane and track. Keep "box this lap" as the request; steering in is yours, and the limiter is automatic. Rivals use the lane too, queue rather than pile up, and can't hit a car in its box. DORD Ring already draws a lane (`ring.js`). The lap itself must not change.

Check: 40 rivals stop in one race and all finish; a stop still pays off in a 20-lap race.

### [ ] 2b. Real pit lanes on every other track

Same lane on every menu track, the kart track and drawn tracks. Where buildings or walls leave no room, keep the old side-of-the-road stop and list those tracks in your report. Never move the lap or put a lane through a building.

### [ ] 3. Rivals with personalities

- The eight named rivals (FAB to LUN) each get a character: clean or dirty, calm or hot-headed, with one line about them shown on the grid before a race. Extras stay plain.
- Dirty ones dive later, leave you just a car's width and lean on you. Nobody swerves into you once alongside or brakes to block you.
- Grudges: contact between you and a rival is remembered through a season or career. A rival with a grudge fights you harder; clean racing lets it fade. Show who holds one.
- Don't change their pace. `quickOvalStart` and the `raceOn` limits still pass.

### [ ] 4. Ghosts: more to chase

Best, last and medal ghosts already exist per track, car and weather (`ghost.js`, `GHOSTS` in `main.js`). Extend that, don't replace it.

- Keep your three best laps and let all three run at once, each a different tint, with the gap to the one ahead.
- "Save ghost" to a small file and "Load ghost" to race someone else's. A loaded file is untrusted: check its size and shape, and that it matches the track and car, and refuse it with a clear message otherwise.

### [ ] 5a. Nice: the lap

A street circuit on real roads, about 5 km, Monaco in spirit: Promenade des Anglais, Quai des États-Unis, round the castle hill to Port Lympia, back through Place Garibaldi and along Boulevard Jean Jaurès to Masséna and the Promenade. Build it like London (`tools/build-london.py`, `tracks/london.geojson`), from OpenStreetMap, keeping the map credit. If a street there is too narrow or not joined up, choose the nearest that works and say so.

Check: it passes the same tests as the other city tracks, and rivals in formula and truck finish it.

### [ ] 5b. Nice: the look

Sea and pebble beach, palms, the pastel fronts of the old town, the white and blue of the Promenade, the port with boats, one or two landmarks drawn by hand (the Negresco dome, the hill). Original shapes, no logos. Keep 60 fps with 40 cars. Add it to the last career stage.

### [ ] 6. Check the lot

Run `node drive/tools/sweep.mjs` with the new tracks and cars, play each new menu path if you can open a browser, fix real bugs and update `drive/BUGS.md` with what only Yann can check.

## When the list is done

Stop. Say which boxes are ticked, which are skipped and why, and what Yann should try first.
