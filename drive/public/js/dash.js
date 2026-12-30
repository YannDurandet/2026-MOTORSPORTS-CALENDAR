// What the dash shows while you practise: the gap to the ghost's lap, and the lap in three sectors
// of five parts each, coloured as they are finished (js/timing.js does the sums).
import { profileOf, timeAt, partsOf, sectorOf, createSplitClock, colourOf, SECTORS, PARTS, SPLITS } from './timing.js';

const empty = (n) => Array(n).fill(null);
const whole = (parts) => Array.isArray(parts) && parts.length === SPLITS && parts.every((v) => v > 0);

/** `elements` are {delta, cells, sectors}; `keep` reads and writes this track's record. */
export function createDash({ delta, cells, sectors }, keep) {
  const boxes = [];
  cells.replaceChildren(...Array.from({ length: SECTORS }, () => {
    const group = document.createElement('div');
    for (let i = 0; i < PARTS; i++) boxes.push(group.appendChild(document.createElement('i')));
    return group;
  }));
  const times = [...sectors.children];
  const profiles = new WeakMap(); // a recorded lap -> its distance against time
  let track, record, clock, lap, shown;

  const profile = (of) => {
    if (!profiles.has(of)) profiles.set(of, profileOf(of, track));
    return profiles.get(of);
  };

  function paint(i, colour) {
    boxes[i].className = colour;
  }
  function paintSector(k, text, colour) {
    times[k].textContent = text ?? `S${k + 1}`;
    times[k].className = colour;
  }

  // the parts just finished: colour them against what has gone before, then remember them
  function take(done) {
    let better = false;
    for (const [i, seconds] of done) {
      const colour = colourOf(seconds, record.ever[i], record.lap?.[i]);
      lap[i] = seconds;
      shown[i] = colour;
      paint(i, colour);
      if (record.ever[i] === null || seconds < record.ever[i]) [record.ever[i], better] = [seconds, true];
      if (i % PARTS !== PARTS - 1) continue;
      const k = (i + 1) / PARTS - 1, sector = sectorOf(lap, k);
      if (sector === null) continue;
      paintSector(k, sector.toFixed(2), colourOf(sector, record.sectors[k], record.lap && sectorOf(record.lap, k)));
      if (record.sectors[k] === null || sector < record.sectors[k]) [record.sectors[k], better] = [sector, true];
    }
    if (better) keep.write(JSON.stringify(record));
    const now = Math.min(SPLITS - 1, (done.at(-1)?.[0] ?? -1) + 1);
    if (done.length) boxes.forEach((box, i) => box.classList.toggle('now', i === now));
  }

  /** A new lap: the last one stays up, faded, until it is driven over. */
  function next() {
    clock.reset();
    lap = empty(SPLITS);
    boxes.forEach((box, i) => {
      box.className = shown[i] ? `${shown[i]} old` : '';
      box.classList.toggle('now', i === 0);
    });
    for (const el of times) el.classList.add('old');
  }

  return {
    /** For a track just loaded. `ghost` is its best lap, if one is stored. */
    load(nextTrack, ghost) {
      track = nextTrack;
      clock = createSplitClock(track.length);
      let stored = null;
      try { stored = JSON.parse(keep.read()); } catch { /* not a record */ }
      record = {
        lap: whole(stored?.lap) ? stored.lap : null,
        ever: stored?.ever?.length === SPLITS ? stored.ever : empty(SPLITS),
        sectors: stored?.sectors?.length === SECTORS ? stored.sectors : empty(SECTORS),
      };
      // a best lap from before there were sectors: work them out from its ghost
      if (!record.lap && ghost) {
        const parts = partsOf(profile(ghost), track.length);
        if (whole(parts)) record = { lap: parts, ever: [...parts], sectors: Array.from({ length: SECTORS }, (_, k) => sectorOf(parts, k)) };
      }
      this.reset();
    },
    /** Back to a clean strip: the lap being driven is given up. */
    reset() {
      shown = empty(SPLITS);
      next();
      times.forEach((_, k) => paintSector(k, record.lap && sectorOf(record.lap, k)?.toFixed(2), 'old'));
      delta.textContent = '–';
      delta.className = 'delta';
    },
    /** Every physics step of a timed lap: `distance` into it, `time` since the line. */
    step(distance, time) {
      const done = clock.step(distance, time);
      if (done.length) take(done);
    },
    /** The lap was completed in `time`, and was a new best if `isBest`. */
    finish(time, isBest) {
      take(clock.finish(time));
      if (isBest && whole(lap)) {
        record.lap = [...lap];
        keep.write(JSON.stringify(record));
      }
      next();
    },
    /** The gap to `reference`, a recorded lap, this far into the lap (null: nothing to show).
     *  Returns it in seconds, for the predicted lap time. */
    gap(reference, distance, time) {
      if (!reference || time === null) {
        delta.textContent = '–';
        delta.className = 'delta';
        return null;
      }
      const seconds = time - timeAt(profile(reference), distance);
      delta.textContent = `${seconds <= 0 ? '−' : '+'}${Math.abs(seconds).toFixed(2)}`;
      delta.className = `delta ${seconds <= 0 ? 'green' : 'yellow'}`;
      return seconds;
    },
  };
}
