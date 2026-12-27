// The map in the corner while you drive: the lap from above with you, your rivals and the ghost
// on it. An SVG that style.css colours, so it follows the theme by itself.
import { shape } from './outline.js';
import { rightOf } from './track.js';

const NS = 'http://www.w3.org/2000/svg';
const SIZE = 176; // px across the track's longer side; style.css shrinks it on small screens
const YOU = 6, OTHER = 4.5;

export function createMinimap(svg) {
  const make = (tag, attributes) => {
    const element = document.createElementNS(NS, tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    return element;
  };
  const road = make('path', { class: 'road' }), line = make('path', { class: 'line' });
  const ghostDot = make('circle', { class: 'ghost', r: OTHER });
  const others = make('g', {});
  const youDot = make('circle', { class: 'you', r: YOU });
  svg.append(road, line, ghostDot, others, youDot);
  const dots = new Map(); // a rival's name -> its dot
  let map = null;

  const put = (dot, thing) => {
    const [x, y] = map.fit(thing.x, thing.z);
    dot.setAttribute('cx', x.toFixed(1));
    dot.setAttribute('cy', y.toFixed(1));
    dot.removeAttribute('display');
  };

  return {
    /** Draws the lap of a track just loaded. */
    load(track) {
      map = shape(track, { points: Math.ceil(track.length / 12), size: SIZE, pad: 8 });
      svg.setAttribute('viewBox', `0 0 ${map.width.toFixed(1)} ${map.height.toFixed(1)}`);
      svg.style.setProperty('--w', map.width.toFixed(1));
      svg.style.setProperty('--h', map.height.toFixed(1));
      road.setAttribute('d', map.d);
      // the start line: a tick across the road
      const [rx, rz] = rightOf(track.frame(0).psi), [x, y] = map.start;
      line.setAttribute('d', `M${x - rx * 7},${y - rz * 7}L${x + rx * 7},${y + rz * 7}`);
    },

    /** `rivals` are [{ name, x, z, colour }]; `ghost` is { x, z } or null. */
    update(you, rivals, ghost) {
      if (!map) return;
      put(youDot, you);
      for (const [name, dot] of dots) if (!rivals.some((r) => r.name === name)) dot.setAttribute('display', 'none');
      for (const rival of rivals) {
        let dot = dots.get(rival.name);
        if (!dot) {
          dot = others.appendChild(make('circle', { class: 'rival', r: OTHER }));
          dots.set(rival.name, dot);
        }
        dot.style.fill = rival.colour;
        put(dot, rival);
      }
      if (ghost) put(ghostDot, ghost);
      else ghostDot.setAttribute('display', 'none');
    },
  };
}
