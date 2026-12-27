// A race as you see it: the rivals' cars, the start lights, the running order and the result.
// The race itself is js/race.js.
import { buildCar } from './car.js';
import { wrapAngle } from './track.js';
import { createRace, calibrate, sectorColours, neighbours } from './race.js';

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

/** A rival's colour where their car is a mark: the running order and the map. */
export const chipOf = (name) => LIVERIES[name].chip ?? LIVERIES[name].body;

/**
 * `place` sits a car flat on the road (main.js does it for yours), `format` writes a lap time and
 * `elements` are {lights, order, title, result}.
 */
export function createRaceDay({ scene, place, format, elements }) {
  const cars = new Map(); // kind and name -> its model, built once and used in every race
  const pacing = new WeakMap(); // track -> kind of car -> how quick the pilot is round it, which takes a moment to find
  let kind = 'formula'; // the car everyone is in this race: the same as yours
  const lamps = [...elements.lights.children];
  let race = null, start = null, written = 0, lit = 0;
  let gaps = { ahead: null, behind: null };
  const sectors = new Map(); // name -> their last three sectors (race.js sectorColours)

  function model(name) {
    let car = cars.get(`${kind} ${name}`);
    if (!car) {
      car = { name, model: buildCar({ cls: kind }), forward: null, up: null, was: null };
      car.forward = car.model.group.position.clone();
      car.up = car.forward.clone();
      scene.add(car.model.group);
      cars.set(`${kind} ${name}`, car);
    }
    return car;
  }

  const rivals = () => (race ? race.entries.filter((e) => !e.you) : []); // everyone but you: P2 too
  const pose = ({ x, z, psi }) => ({ x, z, psi });

  function paint(palette) {
    for (const { name, model: car } of cars.values()) {
      const { body, accent, team, number } = LIVERIES[name];
      car.setPalette({ ...palette, car: { ...palette.car, body, accent, team, number, hub: accent, helmet: accent } });
    }
  }

  function line(entry, place, text, marks) {
    const item = document.createElement('li');
    if (entry.you || entry.human) item.className = 'you';
    const colour = document.createElement('i');
    colour.style.background = entry.you ? 'var(--accent)' : chipOf(entry.name);
    const parts = [String(place), entry.name, text].map((value) => {
      const span = document.createElement('span');
      span.textContent = value;
      return span;
    });
    item.append(parts[0], colour, parts[1]);
    if (marks) { // a mark for each sector
      const row = document.createElement('span');
      row.className = 'marks';
      row.append(...marks.map((sector) => Object.assign(document.createElement('b'), { className: sector?.colour ?? '' })));
      item.append(row);
    }
    item.append(parts[2]);
    return item;
  }

  return {
    get race() { return race; },
    /** The car ahead and behind you, and each driver's sectors, as `order` last saw them. */
    get gaps() { return gaps; },
    sectors,
    /** How many start lights are on. */
    get lit() { return lit; },

    /** Lines everyone up. `player` is your car, `best` your best lap on this track; `two` puts a
     *  second player on the grid. */
    setup(track, racingLine, player, best, palette, { laps, grid, skill, two }) {
      kind = player.cls;
      if (!pacing.has(track)) pacing.set(track, new Map());
      const known = pacing.get(track), weather = `${kind}${track.wet ? ' wet' : ''}`;
      if (!known.has(weather)) known.set(weather, calibrate(track, racingLine));
      race = createRace(track, racingLine, { player, best, laps, grid, skill, two, pacing: known.get(weather) });
      for (const entry of rivals()) {
        const car = model(entry.name);
        car.was = pose(entry.car);
        car.model.group.visible = true;
      }
      paint(palette);
      start = null;
      written = 0;
      gaps = { ahead: null, behind: null };
      sectors.clear();
      elements.order.replaceChildren();
      return race;
    },

    paint,
    /** Shows or hides what a driver's eye would not see of their own car. */
    cockpit: (name, on) => model(name).model.setCockpit(on),
    /** A rival's car on screen. */
    group: (name) => model(name).model.group,
    /** All of a rival's car (car.js). */
    car: (name) => model(name).model,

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
      for (const entry of rivals()) model(entry.name).was = pose(entry.car);
    },

    /** Puts the rivals on screen, `blend` of the way from the last step to this one. `flash`
     *  lights their rain lights. */
    draw(blend, dt, flash = false) {
      for (const entry of rivals()) {
        const { model: car, was, forward, up } = model(entry.name);
        const now = entry.car;
        place(car.group, was.x + (now.x - was.x) * blend, was.z + (now.z - was.z) * blend, was.psi + wrapAngle(now.psi - was.psi) * blend, now.i, forward, up);
        car.setRide(now.ride);
        car.setLean(was.psi + wrapAngle(now.psi - was.psi) * blend, Math.hypot(now.vx, now.vz), dt);
        car.setSteer(now.steer, Math.hypot(now.vx, now.vz));
        car.setBrake(flash || (entry.keys?.brake ?? 0) > 0);
        car.spin((now.vx * Math.sin(now.psi) + now.vz * Math.cos(now.psi)) * dt);
      }
    },

    /** Writes the running order, a few times a second. Returns your place. */
    order(time) {
      const running = race.standings();
      const you = running.indexOf(race.you) + 1;
      if (time < written && elements.order.childElementCount) return you;
      written = time + 0.3;
      const leader = running[0];
      gaps = neighbours(race, gaps);
      for (const entry of running) sectors.set(entry.name, sectorColours(entry, race.entries));
      elements.order.replaceChildren(...running.map((entry, i) => {
        const gap = i ? race.gap(leader, entry) : null;
        const item = line(entry, i + 1, i === 0 ? '' : gap === null ? '' : `+${gap.toFixed(1)}`, sectors.get(entry.name));
        // the leader and those round you: all a small screen has room for
        if (i === 0 || Math.abs(i + 1 - you) <= 1) item.classList.add('near');
        return item;
      }));
      return you;
    },

    /** The result so far: those still out are placed where their pace puts them. */
    result(time) {
      const final = race.entries
        .map((entry) => ({ entry, total: race.expected(entry, time) }))
        .sort((a, b) => a.total - b.total);
      const place = final.findIndex((r) => r.entry.you) + 1;
      const mate = final.findIndex((r) => r.entry.human) + 1; // 0 without a second player
      if (mate) elements.title.textContent = `Player ${place < mate ? 1 : 2} wins`;
      else elements.title.textContent = place === 1 ? 'You win' : `You finished P${place}`;
      elements.result.replaceChildren(...final.map(({ entry, total }, i) => {
        const text = i === 0 ? format(total) : `+${(total - final[0].total).toFixed(1)}`;
        // a player still out has no pace to guess from: they may be parked
        if ((entry.you || entry.human) && entry.finished === null) return line(entry, i + 1, '…');
        return line(entry, i + 1, entry.finished === null ? `${text} …` : text);
      }));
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
