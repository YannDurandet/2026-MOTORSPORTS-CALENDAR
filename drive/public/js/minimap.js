// The map in the corner while you drive: the lap from above with you, your rivals and the ghost
// on it, either the whole lap north up, or close up round your car with the way you are going up.
// An SVG that style.css colours, so it follows the theme by itself.
import { laid, shape } from './outline.js';
import { rightOf } from './track.js';

const NS = 'http://www.w3.org/2000/svg';
const SIZE = 176; // px across the track's longer side; style.css shrinks it on small screens
const YOU = 6, OTHER = 4.5;
const NEAR = 0.5; // px a metre close up: some 350 m across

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
  const sheet = make('g', {}); // the whole lap, moved and turned under your car when close up
  sheet.append(road, line, ghostDot, others, youDot);
  svg.append(sheet);
  const dots = new Map(); // a rival's name -> its dot
  let map = null, near = false, zoom = 1, across = null, turned = 0; // degrees the drawing is turned

  // the whole lap, or a square round your car
  function frame() {
    if (!map) return;
    zoom = near ? NEAR / Math.hypot(...map.fit(1, 0).map((v, i) => v - map.fit(0, 0)[i])) : 1;
    const [width, height] = near ? [SIZE, SIZE] : [map.width, map.height];
    svg.setAttribute('viewBox', `0 0 ${width.toFixed(1)} ${height.toFixed(1)}`);
    svg.style.setProperty('--w', width.toFixed(1));
    svg.style.setProperty('--h', height.toFixed(1));
    svg.parentElement?.classList.toggle('near', near);
    youDot.setAttribute('r', YOU / zoom);
    ghostDot.setAttribute('r', OTHER / zoom);
    for (const dot of dots.values()) dot.setAttribute('r', OTHER / zoom);
    // the start line: a tick across the road
    const [x, y] = map.start, [rx, rz] = across, half = 7 / zoom;
    line.setAttribute('d', `M${x - rx * half},${y - rz * half}L${x + rx * half},${y + rz * half}`);
    if (!near) sheet.removeAttribute('transform');
  }

  const put = (dot, thing) => {
    const [x, y] = map.fit(thing.x, thing.z);
    dot.setAttribute('cx', x.toFixed(1));
    dot.setAttribute('cy', y.toFixed(1));
    dot.removeAttribute('display');
  };

  return {
    /** Draws the lap of a track just loaded. */
    load(track) {
      map = shape(track, { points: Math.ceil(track.length / 8), size: SIZE, pad: 8 });
      road.setAttribute('d', map.d);
      across = laid(track, ...rightOf(track.frame(0).psi));
      turned = track.turned ? 90 : 0;
      frame();
    },

    /** Close up round your car, or the whole lap. */
    setNear(on) {
      near = on;
      frame();
    },

    /** `rivals` are [{ name, x, z, colour }]; `ghost` is { x, z } or null. */
    update(you, rivals, ghost) {
      if (!map) return;
      put(youDot, you);
      for (const [name, dot] of dots) if (!rivals.some((r) => r.name === name)) dot.setAttribute('display', 'none');
      for (const rival of rivals) {
        let dot = dots.get(rival.name);
        if (!dot) {
          dot = others.appendChild(make('circle', { class: 'rival', r: OTHER / zoom }));
          dots.set(rival.name, dot);
        }
        dot.style.fill = rival.colour;
        put(dot, rival);
      }
      if (ghost) put(ghostDot, ghost);
      else ghostDot.setAttribute('display', 'none');
      if (near) { // your car a little below the middle, so more of what is coming shows
        const [x, y] = map.fit(you.x, you.z);
        sheet.setAttribute('transform', `translate(${SIZE / 2} ${SIZE * 0.66}) rotate(${((you.psi * 180) / Math.PI - 180 + turned).toFixed(1)}) scale(${zoom.toFixed(3)}) translate(${(-x).toFixed(1)} ${(-y).toFixed(1)})`);
      }
    },
  };
}
