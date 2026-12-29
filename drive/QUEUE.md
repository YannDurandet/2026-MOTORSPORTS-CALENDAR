# DORD Drive job queue: round 3 (fixes)

For Mistral Vibe. Planned by Claude on 29 December from Yann's play test of the combined build.
Earlier rounds are in this file's git history.

## Rules

- Read `AGENTS.md` and the "Handoff" section of `drive/README.md`, then start at job 1. One session, this folder, branch `claude/project-thread-r8847t`. Never push, never merge, no worktrees.
- While working on a job, check it with a small script of its own in `drive/checks/` that runs in seconds. Run the whole `node drive/test.mjs` **once** per job, just before committing. If it fails, fix and re-check with the small script, then run it once more.
- **Three failed tries, then stop on that job**: `git stash push -u -m "job N failed" -- drive`, write why under it, mark it `[skipped]`, commit this file, go on.
- One commit per job: the fix, the README Handoff and this tick.
- Do what the job says and stop. No polishing, no extra features. Pit lanes stay parked.
- Never change, loosen or delete an existing test to make it pass.
- After a change to `physics.js`, `cars.js` or a track: raise `BUILD` in `telemetry.js`, run `node drive/tools/medals.mjs`. A changed lap also raises that track's `rev` in `tracks.js`.
- "Likely cause" comes from reading the code. Reproduce first; if it's something else, fix that and say so.
- The old tests passed with these bugs in. Each check measures what Yann felt.

## Jobs

### [x] 1. Quick ones

- Qualifying results read `YOU1:12.934`. In `endQualifying` (`main.js`) the name and time are two bare text nodes in a 4-column grid (`#quali-list li`, `style.css`), so they merge. Wrap each in a span.
- During your qualifying lap the other cars show on the map and their engines play: `minimap.update` and `sound.update` still get `rivals`. Give them none until the timesheet.
- "It feels like a full moon night" in dry weather: the dark theme's sky is `#050a1e` (`theme.js`), and Eifel's `#060b14` with green fog (`eifel-palette.js`). Dry gets a clear daylight sky and haze in both themes. Night stays night. Look at screenshots of three tracks.

### [x] 2. Rivals that can fight

Yann wins by 12, 15 and 25 s in the first three career races, and by 35 s (lapping half the field) in the first Kart race.

Cause, measured: rivals aim at `lineTime()` (`createRace` in `race.js`, `base`), but the game's own pilot is much quicker than that. Sotteville rental: `lineTime` 70.4 s, pilot 66.7 s. Kart: 52.1 against 50.3. And `paceFor` capped at 1.04 adds only 0.6%, so asking for faster does nothing.

- Base the aim on the calibrated pilot lap (`pacing.a + pacing.b`), or your best if quicker.
- Going by Yann's gaps, their Kart laps are about 4% quicker than that pilot. Give rivals real headroom: a higher `grip`/`braking` share for their line (`line.js`), without wall hits going up.
- Adapt: after each career or season race, move the field's pace toward your gap to second (aim: a few tenths a lap). Save it with the career. A win by a lot must make the next race clearly harder.

Check: a simulated driver 4% quicker than today's pilot wins race 1 by under 5 s over 3 laps on Sotteville, and by less in race 2.

### [x] 3. Turn one

Large grids always pile up at the first corner (40 cars: Yann goes P40 to P2 in two corners). Likely cause: `OFF_THE_LINE` is 4 s, then everyone converges on the racing line, and the follow limit in `race.js` (around `inLine`) only sees cars already in line.

For the first lap's first braking zone: hold two columns, brake earlier the further back in the queue, and only rejoin the line when there is room.

Check: 40 cars on Lisbon, Nice and Sotteville, first 30 s: spins and wall hits close to zero, nobody stopped, and a flat-out driver from P40 gains at most about 10 places.

### [x] 4. Career and season tracks

- Stage 1 is Sotteville three times (`career.js`, `STAGES`). Use different kart tracks for every round of both kart stages; no car tracks (`ring`) in them.
- A season in a kart starts on Auckland: it draws from `raceMenu()`, which leaves out the kart tracks. With a kart, default to the kart tracks.
- On the season setup, let Yann tick which tracks are in, car tracks and kart tracks alike.
- Saved careers and seasons still load.

Check: a test on the stage lists, and a season made from a ticked list runs exactly that list.

### [x] 5. Quitting keeps your result

"Quitting career after a race, before the next, nukes the last result." Likely: `score()` only runs once the result screen is up, about 2.5 s after your flag (`main.js`, `resultAt`), so leaving before that drops it. Also check a missed stage: its table is emptied at once, which looks the same.

Score as soon as you cross the line or leave. A missed stage keeps its table on show until the next race starts.

Check: finish, quit at once, reload: the result is there, counted once.

### [x] 6. Qualifying like the F1 games

- Now: the car is left standing 600 m back and you drive. Wanted: five red lights while the car drives itself up to speed (`pilot.js`, `flyingStart`), then control is yours before the line.
- Show a ghost of the pole lap to chase: rivals' times are made up (`qualifyingTimes`), so draw them before your lap and replay the pilot's lap in the best one's time, as the medal ghosts do.

Check: control arrives before the line at the speed a good lap carries, and the ghost's lap time equals pole.

### [ ] 7. Rain you can feel

Grip is applied (`WET.grip` 0.76 in `physics.js`: the pilot is 6% slower), but a kart driven flat out never slides. Make exceeding grip in the wet break the rear loose: slide on power or braking into a turn, catchable, and lower grip for cars with no downforce. Check the career's wet round really starts wet.

Check: the same flat-out inputs through a bend hold in the dry and slide in the wet; a wet kart lap is at least 10% slower; rivals still finish without piling up.

### [ ] 8. Racing line

- Braking zones only show well on long straights (seen: kart, Auckland). Likely: `brakeAt` (`line.js`) judges from your speed *now*, so on a short straight it turns red only when you're at the corner. Judge from the speed you will have when you get there.
- A prototype at 350 km/h shows nothing before chicanes: check the speed the line holds there first.
- At sunset the red turns white. Not found by reading: `golden()` leaves `line` alone. Reproduce with a screenshot.

Check: for every corner that needs brakes, on Auckland (kart) and two tracks with chicanes (prototype), red appears before the braking point.

### [ ] 9. Eifel

Too narrow ("kart track"), flat out for most of a lap, walls where the real one has grass, no kerbs (`data/eifel.json` has no `kerbs`; built by its tool from OpenStreetMap).

Road at least 11 m, grass run-off before the barrier, kerbs on the corners, and check that a prototype has to brake for the real corners.

### [ ] 10. Buildings, tunnels, floating things

- Hollow buildings you drive through, on the track: Nice, Rio, London, New York (a lot). No footprint in those four `.json` files covers the road's centre line (checked), so look first at what is drawn at run time: the look files, `city.js`, roofs. Build the scene and fail on any triangle in the road corridor between 0.3 and 4 m up, for every track.
- Rio's tunnel is a huge white wall: the terrain isn't opened at the portals (`city.js`, around `buried`).
- Paris buildings floating: 6 footprints stand more than 1 m over the ground (worst 3 m); San Francisco has 7.
- San Francisco glitching or doubled buildings: 19 footprints sit inside another (Paris 30). Drop or trim the duplicates in the build tool.

### [ ] 11. Formula car, right side

The whole right side renders wrong. Likely: mirrored parts in `car.js` (`side * x`) flip the triangle winding, so their normals point inwards. Check the other cars the same way.

Check: a test that each mirrored pair's normals mirror each other.

### [ ] 12. New laps for London, San Francisco, Tokyo and Rio

Yann: "just rectangles and long boring straights". **Lisbon and Nice are the benchmark: don't touch them.** One commit per city. Real streets only, same build tools. Directions to try: London through the lanes of the City; San Francisco with more hills and Lombard Street; Tokyo back streets plus one fast section; Rio down through Santa Teresa to the beach.

Check: each has at least 14 real corners and no straight over 900 m; put a top-down picture of each in `drive/checks/` for Yann.

### [ ] 13. Cross-class races

Last. Pairs: Prototype with GT, Kart with Rental kart, Formula with Junior. A "Multi-class" choice on race setup; you pick your car; faster class grids ahead; positions per class and overall. Each car has its own physics (`race.js` gives every rival the player's car today). The faster class passes cleanly.

Check: 10 laps, 40 cars, each pair: everyone finishes, the faster class laps the slower, wall hits near a single-class race.

## When the list is done

Stop. Say what is fixed, what is skipped and why, and what Yann should try first, at `localhost:8800`.
