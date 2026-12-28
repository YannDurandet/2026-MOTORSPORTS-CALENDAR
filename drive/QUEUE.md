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

## Jobs

### [x] 0. Save the work already in the folder

The live racing line and the regenerated `drive/public/data/medals.json` are uncommitted. Run `git status`, then `node drive/test.mjs`, then commit what is under `drive/` (this file included) and `AGENTS.md` if it changed. Leave any other changed file alone. If the test fails, fix the racing line first.

### [x] 1. Finish the rivals' mixed pace and defending

It is unfinished, in the stash named "rivals pace+defending WIP" (find it with `git stash list`, bring it back with `git stash pop` and its number). It failed `quickOvalStart`. The racing line was written after it was stashed, so resolve any conflict keeping both.

Problem: in a 40-kart race on the oval Yann went from 40th to 1st, and the top 26 finished within 3 s. The rivals all run one pace in one train.

- Each rival has its own pace, from quick front-runners to slow backmarkers, steady for the whole race with small lap-to-lap variation. Widen the gaps in `RIVALS` and `EXTRAS` in `race.js`; don't add a second pace system.
- "Rivals" (Rookie, Pro, Legend) still moves the whole field.
- The front few make one move to cover the inside when you are about to pass, then hold their line. No weaving, no swerving into you once alongside, no braking to block. `entry.cover` already does part of this: extend it.
- Don't slow the player's car, don't give rivals extra grip or speed to catch up, and keep the way they attack from behind.

Two tests set the limits: `quickOvalStart` (a flat-out driver from P9 must not be in the first two after a quarter lap) and `raceOn` (first to last under 30 s over 3 laps). Meet both by changing the rivals, not the tests.

Check: 9 and 40 cars, oval and Paris, formula and kart. Write before and after figures in the commit message: first-to-last gap, crashes, wall hits. Crashes must not go up noticeably.

### [x] 2. Rivals make mistakes under pressure

Rivals already brake late or spin now and then (`slip()` in `race.js`, `slips` per driver).

- A rival with a car close behind (about 1 s) for a few corners gets noticeably more likely to brake late or run wide. Spins stay rare.
- It applies whether the chaser is you or another rival. Front-runners crack less than backmarkers.
- A mistake can be seen and used: they lose time and a gap opens. It never throws them into you.

Don't change their pace, attacking or defending.

Check: in simulated races with a fixed seed, count mistakes with and without pressure and put both figures in the commit message. Wall hits and spins stay within the existing test limits.

### [x] 3. Pit stops in long races

Only in races of 10 laps or more. Shorter races, time trial, medals, the ghost and the daily challenge behave exactly as they do now.

- Tyres wear as you race and lose grip gradually. Tune it so that in a 20-lap race one stop is a few seconds quicker than none.
- There is no pit lane on the tracks: don't build one and don't change the tracks. Press a free key (and an on-screen button, for touch) to "box this lap". At the line the car pulls to the side of the start straight, stops for a few seconds and leaves on fresh tyres. A car that is stopped or pulling out can't be hit.
- Rivals stop too, on different laps, and brake earlier as their tyres wear.
- The screen shows tyre condition. The racing line colours use the worn grip.
- Two players: each can box for themselves.

This changes physics: follow the `BUILD` and medals rule. Check that a replay of a recorded lap still comes out the same.

Check: a 20-lap race on the oval and on Paris, simulated, one stop against none, with the two times in the commit message. Nobody gets stuck stopping or leaving, with 40 cars too.

### [x] 3b. A drawn kart track at kart size

Yann traced their local track (Circuit de l'Europe, Sotteville-sous-le-Val) and raced 40 karts on it. It feels far too big: top speed 145 km/h and a 1:25 lap. In real life the karts reach about 70 and lap in 1:08.

Why, from the code: "Trace a map" can't be told a picture covers less than 400 m (`rescale` in `editor.js`), and this track's photo covers roughly 150 to 200 m. The road is also 13 or 14 m wide (`HALF`), bends tighter than 12 or 18 m are opened up (`TIGHT`, in `draw.js`), and the Kart tops out at 144 km/h.

- On the drawing board, show the lap length and let Yann set it. The whole drawing scales to it. This works on the track already saved in their browser, so they don't redraw.
- A traced picture can be set down to 50 m across.
- A "Kart track" choice next to countryside and city: road about 8 m wide, bends down to about 6 m radius, small verges, scenery sized to match. Check the smoothing doesn't round the hairpins off. Countryside and city tracks, and the ones in the menu, stay exactly as they are.
- A new car, "Rental kart", that tops out at 70 km/h and feels like the Kart otherwise. Keep the current Kart as it is. The racing line, rivals and medals work with it (`BUILD` and medals rule).

Check: in a test, a traced kart layout keeps its tight bends, 40 karts finish a race on it without piling up, and a rental kart reaches about 70 km/h and laps a 1.1 km version in about 1:08 (1.1 km is a guess at the real length: say in the commit message what length gives 1:08).

### [x] 4. Qualifying before a race

Add "Qualifying" to the "Start" choices on the race and season setup screen ("On pace" is what the code calls `quali`: that is not this, leave it as it is).

- One timed lap alone with a short run-up to the line, no rewind. Rivals get one time each from their pace, with a little luck.
- Then a timesheet showing everyone, and the race starts from the grid it gives.
- Skipping it from the pause menu starts you last. Not offered with 2 players. In a season you qualify before every round.
- Works with keys, mouse, gamepad and touch, like the rest of the menu.
- A qualifying lap does not count as a record.

Check: in a test, a quick lap puts you on pole and a slow one puts you last, at 9 and 40 cars.

### [ ] 5. Stay smooth with 40 cars

Yann's computer holds 60 fps with 9 cars; 40 is unmeasured there and about doubles the script time of a frame.

- First measure: time per step of the race code with 40 cars in Node, and draw calls per frame if you can open the game in a browser. Write the figures down.
- Add a small frames-per-second readout that only shows with `?fps` in the address, so Yann can read it off.
- Then cut the biggest costs: allocations every frame, drawing detail on far cars, anything done for cars nobody can see.

Cars must behave exactly as before: a race with the same seed gives the same order and times. Nothing near the player may look different.

Check: before and after figures in the commit message.

### [x] 6. Bug hunt on every track and car

Write `drive/tools/sweep.mjs`: for every track and every car, dry and wet, a simulated one-lap race with 9 cars. Report cars that never finish, cars put back on the road, wall hits, spins, and any `NaN` or error.

Fix real bugs, worst first, each with a test if one fits. Don't retune cars or move walls to make numbers look nicer: write those down for Yann instead. Put what you found, fixed and left in `drive/BUGS.md`, including anything only a person driving can check.

## When the list is done

Stop. Say which boxes are ticked, which are skipped and why, and what Yann should try first.
