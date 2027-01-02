// The medal cabinet: every track against every car that races there, with the medal your best lap has in each,
// and a challenge for each day. The day's challenge is plain (drive/test.mjs picks a few).

/** A date as the day it is where you are: 2027-01-31. */
export const dayOf = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

const hash = (text) => {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822519); // stir: days that differ by one digit must not march in step
  return (h ^ (h >>> 13)) >>> 0;
};

// (dry comes up twice as often as each of the others)
const SKIES = ['dry', 'dry', 'sunset', 'night', 'wet'];

/** The track, car and weather everyone is given on `day`. */
export function challengeFor(day, tracks, cars) {
  const pick = (list, salt) => list[hash(`${salt} ${day}`) % list.length];
  return { day, track: pick(tracks, 'track'), cls: pick(cars, 'car'), weather: pick(SKIES, 'sky') };
}

/**
 * Fills the table: a row for each of `tracks` and a column for each of `cars`, both [id, name].
 * `cell(track, car)` says what is there, {medal, time} (either may be null), or is null where
 * that car doesn't race; `pick(track, car)`
 * is called for the one pressed. Returns how many of each medal there are.
 */
export function fill(table, { tracks, cars, cell, pick, format, dot }) {
  const count = { gold: 0, silver: 0, bronze: 0 };
  const head = document.createElement('tr');
  head.append(document.createElement('td'));
  for (const [, name] of cars) {
    const th = document.createElement('th');
    th.scope = 'col';
    const span = document.createElement('span'); // stood on end, so that nine fit on a phone
    span.textContent = name;
    th.append(span);
    head.append(th);
  }
  table.replaceChildren(head);
  for (const [track, trackName] of tracks) {
    const row = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = trackName;
    row.append(th);
    for (const [car, carName] of cars) {
      const td = document.createElement('td'), lap = cell(track, car);
      row.append(td);
      if (!lap) continue;
      const { medal, time } = lap;
      if (medal) count[medal]++;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.cell = `${track} ${car}`;
      const said = `${trackName}, ${carName}: ${time ? `${format(time)}${medal ? `, ${medal}` : ''}` : 'no lap yet'}`;
      button.setAttribute('aria-label', said);
      button.title = said;
      // a lap with no medal is filled in faintly, so you can see where you have been
      button.append(dot(medal));
      if (time && !medal) button.firstChild.classList.add('driven');
      button.addEventListener('click', () => pick(track, car));
      td.append(button);
    }
    table.append(row);
  }
  return count;
}
