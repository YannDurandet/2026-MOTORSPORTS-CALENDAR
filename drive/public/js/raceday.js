// A race as you see it: the rivals' cars, the start lights, the running order and the result.
// The race itself is js/race.js.
import { buildCar } from './car.js';
import { wrapAngle } from './track.js';
import { CARS } from './cars.js';
import { racingLine as lineFor } from './line.js';
import { createRace, calibrate, sectorColours, neighbours, rowsShown, RIVALS } from './race.js';

// `team` puts another name than DORD's on the sides and the rear wing; `chip` is its colour in
// the running order, where the body's would not show; `number` is painted on the car
const LIVERIES = {
  FAB: { number: '1', body: '#0b0d14', accent: '#ffffff', team: 'drndt', chip: '#9aa3b5' },
  OPU: { number: '2', body: '#ffffff', accent: '#0b0d14', team: 'drndt' },
  SON: { number: '3', body: '#031d2f', accent: '#ece7d4', team: 'vantage', chip: '#2d6a94' },
  HAI: { number: '4', body: '#ece7d4', accent: '#031d2f', team: 'vantage' },
  AST: { number: '5', body: '#ff7a1a', accent: '#12182b' },
  SOL: { number: '6', body: '#f4c20d', accent: '#12182b' },
  TER: { number: '7', body: '#17a36b', accent: '#ffffff' },
  LUN: { number: '8', body: '#7b3ff2', accent: '#ffffff' },
  P2: { number: '2', body: '#ffd23f', accent: '#12182b' }, // the second player on your keyboard
};
// The rest of a big grid: a paint each, first as the body and then as the trim on a dark or a white
// car, now and then with another team's name. Numbers from 9 up, leaving 27 to you.
const PAINTS = ['#d7263d', '#1b998b', '#f46036', '#3d5a80', '#e2c044', '#9bc53d', '#e55381', '#5bc0eb', '#8d99ae', '#6a4c93', '#ff9f1c', '#0f7173', '#b5651d', '#f7b2bd', '#7bdff2', '#c2f970'];
const DARK = new Set(['#3d5a80', '#6a4c93', '#0f7173']); // these take white trim, the rest dark
RIVALS.slice(8).forEach(({ name }, i) => {
  const paint = PAINTS[i % PAINTS.length];
  const [body, accent] = i < PAINTS.length ? [paint, DARK.has(paint) ? '#ffffff' : '#12182b'] : [i % 2 ? '#ffffff' : '#12182b', paint];
  LIVERIES[name] = {
    number: String(i < 18 ? i + 9 : i + 10), body, accent, team: [undefined, 'drndt', undefined, 'vantage'][i % 4],
    chip: body === '#12182b' ? accent : undefined,
  };
});

/** A rival's colour where their car is a mark: the running order and the map. */
export const chipOf = (name) => LIVERIES[name].chip ?? LIVERIES[name].body;

const FAR = 45; // m: past this a rival is drawn as one plain shape (car.js setFar), through a normal lens
const LENS = Math.tan(Math.PI / 6); // the lens that is for; a longer one brings a car closer

/**
 * `place` sits a car flat on the road (main.js does it for yours), `format` writes a lap time and
 * `elements` are {lights, order, title, result, below, dash}, `below` and `dash` being what the
 * running order has to stop short of when they reach across to its column.
 */
export function createRaceDay({ scene, place, format, elements }) {
  const cars = new Map(); // kind and name -> its model, built once and used in every race
  const pacing = new WeakMap(); // track -> kind of car -> how quick the pilot is round it, which takes a moment to find
  let kind = 'formula'; // the car everyone is in this race: the same as yours
  const lamps = [...elements.lights.children];
  let race = null, start = null, written = 0, lit = 0;
  let gaps = { ahead: null, behind: null };
  let found = false; // whether the result has been scrolled to your line
  const sectors = new Map(); // name -> their last three sectors (race.js sectorColours)
  const sectorCount = new Map(); // name -> how many sectors they had done at the last redraw, so a new one flashes once
  let classOrder = []; // the classes of a multi-class race, in grid order, so the tower's views keep a steady order

  // rows of the running order there is room for. The tower runs down the left side to the bottom
  // of the screen, keeping the gap every panel keeps from the edge (--gap, measured off the left
  // column) plus its own bottom padding and border — but never into the map (bottom left on touch)
  // or the dash, when either reaches across to the left column. Short windows show fewer rows
  function room() {
    const list = elements.order, row = (list.querySelector('li:not(.class)') ?? list.firstElementChild)?.offsetHeight || 15, gap = parseFloat(getComputedStyle(list).rowGap) || 0;
    const at = list.getBoundingClientRect(), panel = list.parentElement.getBoundingClientRect();
    const edge = (list.closest('.left')?.getBoundingClientRect().left || 16) + 9; // --gap, and the panel's padding and border
    let floor = innerHeight - edge;
    for (const el of [elements.below, elements.dash]) {
      const rect = el?.getBoundingClientRect();
      if (rect?.top > 0 && rect.left < panel.right) floor = Math.min(floor, rect.top - 20); // a margin above the map or the dash
    }
    const space = floor - at.top;
    return Math.max(1, Math.floor((space + gap) / (row + gap)));
  }

  function model(entry) {
    const cls = entry.car?.cls ?? kind; // a multi-class race: each rival has its own car's shape
    let car = cars.get(`${cls} ${entry.name}`);
    if (!car) {
      car = { name: entry.name, model: buildCar({ cls }), forward: null, up: null, was: null };
      car.forward = car.model.group.position.clone();
      car.up = car.forward.clone();
      scene.add(car.model.group);
      cars.set(`${cls} ${entry.name}`, car);
    }
    return car;
  }
  const byName = (name) => race?.entries.find((e) => e.name === name);

  const rivals = () => (race ? race.entries.filter((e) => !e.you) : []); // everyone but you: P2 too
  const pose = ({ x, z, psi }) => ({ x, z, psi });

  function paint(palette) {
    for (const { name, model: car } of cars.values()) {
      const { body, accent, team, number } = LIVERIES[name];
      car.setPalette({ ...palette, car: { ...palette.car, body, accent, team, number, hub: accent, helmet: accent } });
    }
  }

  function line(entry, place, text, marks, flash = -1) {
    const item = document.createElement('li');
    if (entry.you || entry.human) item.className = 'you';
    const colour = document.createElement('i');
    colour.style.background = entry.you ? 'var(--accent)' : chipOf(entry.name);
    const parts = [String(place), entry.name, text].map((value) => {
      const span = document.createElement('span');
      span.textContent = value;
      return span;
    });
    parts[1].className = 'name'; // the driver's name, which the fastest-lap mark colours purple
    item.append(parts[0], colour, parts[1]);
    if (marks) { // a mark for each sector; `flash` is the one just completed, blinking twice once
      const row = document.createElement('span');
      row.className = 'marks';
      row.append(...marks.map((sector, k) => Object.assign(document.createElement('b'), { className: [sector?.colour, k === flash && sector ? 'flash' : ''].filter(Boolean).join(' ') })));
      item.append(row);
    }
    item.append(parts[2]);
    return item;
  }

  // whole laps down in a gap of `seconds`, a lap of `ref` being its best of the race (0 under a lap)
  function lapsOf(seconds, ref) {
    const lap = ref?.best ?? null;
    return seconds !== null && lap && seconds >= lap ? Math.floor(seconds / lap) : 0;
  }

  // a gap as the screens write it: seconds, or whole laps once the car is a full lap or more
  // behind the car the gap is measured to
  function gapText(seconds, ref) {
    if (seconds === null) return '';
    const n = lapsOf(seconds, ref);
    return n ? `+${n} Lap${n > 1 ? 's' : ''}` : `+${seconds.toFixed(1)}`;
  }

  // a long result opens at your line, between the headline and the buttons, both of which stay put
  function revealYou() {
    const you = !found && elements.result.querySelector('.you');
    if (you) {
      const panel = elements.result.parentElement, head = elements.title.offsetHeight;
      const room = panel.clientHeight - head - panel.querySelector('.row').offsetHeight;
      panel.scrollTop = you.offsetTop + you.offsetHeight > head + room ? you.offsetTop - head - room / 2 : 0;
    }
    found = true;
  }

  // a multi-class result: one block per class under its name, in the running order, with real gaps
  // worked out from where each car is on the track — to the class winner and to the car ahead in
  // class — so a car still running when you finish is not cut off with an ellipsis
  function resultByClass() {
    const running = race.standings();
    const leader = running[0]; // the overall winner: the result is up, so someone (you) has finished
    const place = running.indexOf(race.you) + 1;
    const mate = running.findIndex((entry) => entry.human) + 1; // 0 without a second player
    if (mate) elements.title.textContent = `Player ${place < mate ? 1 : 2} wins`;
    else elements.title.textContent = place === 1 ? 'You win' : `You finished P${place}`;
    const blocks = new Map(); // class -> its cars, in the running order
    for (const entry of running) {
      const cls = entry.car.cls;
      if (!blocks.has(cls)) blocks.set(cls, []);
      blocks.get(cls).push(entry);
    }
    const rows = [];
    for (const [cls, entries] of blocks) {
      const head = document.createElement('li');
      head.className = 'class';
      head.textContent = CARS[cls].name;
      rows.push(head);
      entries.forEach((entry, i) => {
        let text;
        if (i === 0) {
          // the class winner: their race time, or their laps behind the overall winner
          const gap = entry === leader ? null : race.gap(leader, entry);
          const laps = lapsOf(gap, leader);
          text = laps ? `+${laps} Lap${laps > 1 ? 's' : ''}` : entry.finished !== null ? format(entry.finished) : gapText(gap, leader);
        } else {
          // everyone else: the gap to the class winner, and to the car ahead in class
          text = [gapText(race.gap(entries[0], entry), entries[0]), gapText(race.gap(entries[i - 1], entry), entries[i - 1])].filter(Boolean).join(' · ');
        }
        rows.push(line(entry, i + 1, text));
      });
    }
    elements.result.replaceChildren(...rows);
    revealYou();
    return running.map((entry) => entry.name);
  }

  return {
    get race() { return race; },
    /** The car ahead and behind you, and each driver's sectors, as `order` last saw them. */
    get gaps() { return gaps; },
    /** A neighbour's gap as the dash writes it: seconds, or whole laps of the car in front. */
    gapOf(side) {
      const near = gaps[side];
      if (near?.seconds == null) return '–';
      const n = lapsOf(near.seconds, side === 'ahead' ? race.entries.find((e) => e.name === near.name) : race.you);
      return n ? `+${n} Lap${n > 1 ? 's' : ''}` : `${near.seconds.toFixed(1)} s`;
    },
    sectors,
    /** How many start lights are on. */
    get lit() { return lit; },

    /** Lines everyone up. `player` is your car, `best` your best lap on this track; `two` puts a
     *  second player on the grid. */
    setup(track, racingLine, player, best, palette, { laps, minutes, grid, skill, two, cars: size, alone = false, grudges = {}, off = 0, mix = null }) {
      kind = player.cls;
      if (!pacing.has(track)) pacing.set(track, new Map());
      const known = pacing.get(track);
      // a multi-class race needs the pace worked out per class, each cached as its own kind's is
      const pacings = {};
      for (const cls of new Set([player.cls, ...(mix ?? [])])) {
        const key = `${cls}${track.wet ? ' wet' : ''}`;
        if (!known.has(key)) known.set(key, calibrate(track, cls === player.cls ? racingLine : lineFor(track, { cls })));
        pacings[cls] = known.get(key);
      }
      race = createRace(track, racingLine, { player, best, laps, minutes, grid, skill, two, cars: size, pacing: pacings[player.cls], pacings, lines: { [player.cls]: racingLine }, mix, grudges, off });
      classOrder = [...new Set(race.entries.map((entry) => entry.car.cls))]; // grid order: the quicker class first
      for (const entry of rivals()) {
        const car = model(entry);
        car.was = pose(entry.car);
        car.model.group.visible = !alone; // alone: qualifying, until the timesheet has given the grid
      }
      paint(palette);
      start = null;
      found = false;
      written = 0;
      gaps = { ahead: null, behind: null };
      sectors.clear();
      sectorCount.clear();
      elements.order.replaceChildren();
      return race;
    },

    paint,
    /** The rivals' cars back on screen, after a qualifying lap alone. */
    reveal() {
      for (const entry of rivals()) model(entry).model.group.visible = true;
    },
    /** Shows or hides what a driver's eye would not see of their own car. */
    cockpit: (name, on) => model(byName(name)).model.setCockpit(on),
    /** A rival's car on screen. */
    group: (name) => model(byName(name)).model.group,
    /** All of a rival's car (car.js). */
    car: (name) => model(byName(name)).model,

    /** Starts the lights: one more every second, then out after a moment of the starter's choosing. */
    lights() {
      start = { t: 0, out: 5.4 + Math.random() * 1.2 };
      lit = 0;
      lamps.forEach((lamp) => lamp.classList.remove('on'));
      elements.lights.hidden = false;
    },
    /** Moves the lights on. True from the moment they go out. */
    wait(dt) {
      if (!start) return false;
      start.t += dt;
      lit = start.t >= start.out ? 0 : Math.min(5, Math.floor(start.t));
      lamps.forEach((lamp, i) => lamp.classList.toggle('on', i < lit));
      return start.t >= start.out;
    },
    hideLights() {
      elements.lights.hidden = true;
    },

    /** Call before a physics step, so that the cars can be drawn between two of them. */
    remember() {
      for (const entry of rivals()) model(entry).was = pose(entry.car);
    },

    /** Puts the rivals on screen, `blend` of the way from the last step to this one. `flash`
     *  lights their rain lights. `eyes` are the cameras: a car far off from all of them gets its
     *  body placed but no detail worked out — at that distance none of it can be seen. */
    draw(blend, dt, flash = false, eyes = []) {
      for (const entry of rivals()) {
        const shown = model(entry), { model: car, was, forward, up } = shown;
        const now = entry.car;
        const x = was.x + (now.x - was.x) * blend, z = was.z + (now.z - was.z) * blend;
        const psi = was.psi + wrapAngle(now.psi - was.psi) * blend;
        place(car.group, x, z, psi, now.i, forward, up);
        let away = Infinity;
        for (const { position: at, fov } of eyes) away = Math.min(away, Math.hypot(x - at.x, z - at.z) * Math.tan((fov * Math.PI) / 360) / LENS);
        // a few metres between going and coming back, so it does not flick to and fro
        shown.far = away > (shown.far ? FAR - 5 : FAR);
        car.setFar(shown.far);
        car.setBrake(flash || (entry.keys?.brake ?? 0) > 0);
        if (shown.far) continue;
        car.setRide(now.ride);
        car.setLean(psi, Math.hypot(now.vx, now.vz), dt);
        car.setSteer(now.steer, Math.hypot(now.vx, now.vz));
        car.spin((now.vx * Math.sin(now.psi) + now.vz * Math.cos(now.psi)) * dt);
      }
    },

    /** Writes the running order, a few times a second. Returns your place. */
    order(time) {
      const running = race.standings();
      const you = running.indexOf(race.you) + 1;
      if (time < written && elements.order.childElementCount) return you;
      // the first draw is before the rest of the dash is in place: once more straight after it
      written = elements.order.childElementCount ? time + 0.3 : -1;
      const leader = running[0];
      gaps = neighbours(race, gaps);
      const fresh = new Map(); // name -> the mark of the sector just completed, to flash once, not on every redraw
      for (const entry of running) {
        sectors.set(entry.name, sectorColours(entry, race.entries));
        const count = entry.splits.count, was = sectorCount.get(entry.name) ?? 0;
        if (count > was) fresh.set(entry.name, (count - 1) % 3);
        sectorCount.set(entry.name, count);
      }
      elements.order.classList.toggle('crowd', running.length > 16);
      const live = race.entries[0]?.timer?.start !== null; // the lights are out once the leader is timed
      // the race's fastest lap so far, and who holds it: marked purple, the mark moving when beaten
      let quickest = null;
      for (const entry of race.entries) if (entry.best !== null && (quickest === null || entry.best < quickest.best)) quickest = entry;
      const rows = [];
      // one car's row: its place, the gap to the car the gap is measured to, and its sectors
      const addRow = (entry, place, ref, cut, near) => {
        const gap = place > 1 && ref !== entry ? race.gap(ref, entry) : null;
        // before the lights the rows carry no personality text, on hover either; once racing: the gap
        const text = live ? (place === 1 ? '' : gapText(gap, ref)) : '';
        const item = line(entry, place, text, sectors.get(entry.name), fresh.get(entry.name) ?? -1);
        if (entry === quickest) item.classList.add('fastest'); // holding the race's fastest lap
        if (near) item.classList.add('near'); // the leader and those round you: all a small screen has room for
        if (cut) item.classList.add('cut'); // some left out above
        rows.push(item);
      };
      if (race.mix) {
        // the view rotates every 30 s of the race: each class alone, then all classes together
        // with gaps to their own leader, then the same layout with gaps to the overall leader,
        // and round again. Before the lights the classes sit together as they always did
        const views = [...classOrder.map((cls) => ({ cls })), { to: 'class' }, { to: 'overall' }];
        const view = live ? views[Math.floor(time / 30) % views.length] : views[views.length - 2];
        const label = (text) => {
          const head = document.createElement('li');
          head.className = 'class near';
          head.textContent = text;
          rows.push(head);
        };
        if (view.cls) {
          // one class alone, the tower's full height, placed within the class, gaps to its leader
          label(CARS[view.cls].name);
          const entries = running.filter((entry) => entry.car.cls === view.cls);
          const mine = entries.indexOf(race.you); // -1 in the class you are not in
          const shown = rowsShown(entries.length, mine, room() - 1);
          shown.forEach((i, k) => addRow(entries[i], i + 1, entries[0], k && i > shown[k - 1] + 1, i === 0 || (mine >= 0 && Math.abs(i - mine) <= 1)));
        } else {
          // all classes together, each an equal share of the height, under the view's label
          label(view.to === 'class' ? 'Gap to class leader' : 'Gap to overall leader');
          const blocks = new Map(); // class -> its cars, in the running order
          for (const entry of running) {
            const cls = entry.car.cls;
            if (!blocks.has(cls)) blocks.set(cls, []);
            blocks.get(cls).push(entry);
          }
          const fit = Math.max(1, Math.floor((room() - blocks.size - 1) / blocks.size)); // rows per block, the label and headers included in the room
          for (const [cls, entries] of blocks) {
            label(CARS[cls].name);
            const mine = entries.indexOf(race.you); // -1 in the class you are not in
            const shown = rowsShown(entries.length, mine, fit);
            const ref = view.to === 'overall' ? leader : entries[0]; // gaps to the overall leader, or to each class's own
            shown.forEach((i, k) => addRow(entries[i], i + 1, ref, k && i > shown[k - 1] + 1, i === 0 || (mine >= 0 && Math.abs(i - mine) <= 1)));
          }
        }
      } else {
        // with a big grid not everyone fits: the front, and those round you
        const shown = rowsShown(running.length, you - 1, room());
        shown.forEach((i, k) => addRow(running[i], i + 1, leader, k && i > shown[k - 1] + 1, i === 0 || Math.abs(i + 1 - you) <= 1));
      }
      elements.order.replaceChildren(...rows);
      return you;
    },

    /** The result so far: those still out are placed where their pace puts them. */
    result(time) {
      if (race.mix) return resultByClass(); // one block per class, with real gaps
      const final = race.entries
        .map((entry) => ({ entry, total: race.expected(entry, time) }))
        .sort((a, b) => a.total - b.total);
      const place = final.findIndex((r) => r.entry.you) + 1;
      const mate = final.findIndex((r) => r.entry.human) + 1; // 0 without a second player
      if (mate) elements.title.textContent = `Player ${place < mate ? 1 : 2} wins`;
      else elements.title.textContent = place === 1 ? 'You win' : `You finished P${place}`;
      elements.result.replaceChildren(...final.map(({ entry, total }, i) => {
        const down = entry.finished === null ? 0 : race.laps - (entry.done ?? race.laps); // flagged laps short
        const text = i === 0 ? format(total) : down ? `+${down} Lap${down > 1 ? 's' : ''}` : gapText(total - final[0].total, final[0].entry);
        // a player still out has no pace to guess from: they may be parked
        if ((entry.you || entry.human) && entry.finished === null) return line(entry, i + 1, '…');
        return line(entry, i + 1, entry.finished === null ? `${text} …` : text);
      }));
      revealYou();
      return final.map(({ entry }) => entry.name);
    },

    /** Writes a season's table (season.js) into `list`, in the result's style. */
    table(list, rows) {
      list.replaceChildren(...rows.map(({ name, points }, i) => line({ name, you: name === 'YOU' }, i + 1, `${points} pts`)));
    },

    end() {
      for (const { model: car } of cars.values()) car.group.visible = false;
      elements.lights.hidden = true;
      race = start = null;
    },
  };
}
