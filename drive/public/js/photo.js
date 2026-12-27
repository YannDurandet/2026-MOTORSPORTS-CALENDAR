// Photo mode: the replay stops, you walk the camera round the car, frame the shot for a post and
// save it, with DORD's mark, the circuit and the map credit on the picture.
import * as THREE from 'three';
import { LOGO_BOX, LOGO_PATH } from './logo.js';

const FORMATS = [['Post 4:5', 4 / 5], ['Square', 1], ['Story 9:16', 9 / 16], ['Wide 16:9', 16 / 9]];
const LENSES = [['as shot', null], ['wide', 62], ['normal', 40], ['long', 22]];
const SHORT = 1440; // px across the short side of a saved picture
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const half = (fov) => Math.tan((fov * Math.PI) / 360);

// the private copy saves through the page it sits in; anywhere else the browser does it
let store = null;
window.claude?.use?.('downloads').then((downloads) => { store = downloads; }, () => {});

// toDataURL and not toBlob: a phone only lets you share straight from the tap that asked
function jpeg(canvas) {
  const url = canvas.toDataURL('image/jpeg', 0.92);
  const text = atob(url.slice(url.indexOf(',') + 1));
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return new Blob([bytes], { type: 'image/jpeg' });
}

/** Resolves to what to tell the player: '' when they changed their mind. */
async function keep(blob, filename) {
  if (window.claude) {
    if (!store) return 'Can’t save here';
    try {
      await store.save({ filename, data: blob });
      return 'Saved';
    } catch (error) {
      return error.code === 'declined' ? '' : 'Couldn’t save';
    }
  }
  const file = new File([blob], filename, { type: blob.type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] }); // to Photos, or straight to the app
      return '';
    } catch (error) {
      if (error.name === 'AbortError') return '';
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  return 'Saved';
}

// the mark and what you are looking at, along the foot, and the map credit under them
function dress(g, w, h, { caption, line, credit }) {
  const s = Math.min(w, h), margin = s * 0.045, small = s * 0.0135;
  // text no wider than the picture
  const fit = (text, font, size) => {
    g.font = font(size);
    const room = w - 2 * margin, wide = g.measureText(text).width;
    if (wide > room) g.font = font((size * room) / wide);
  };
  g.textBaseline = 'alphabetic';
  if (caption) {
    const shade = g.createLinearGradient(0, h - s * 0.3, 0, h);
    shade.addColorStop(0, 'rgba(5, 10, 30, 0)');
    shade.addColorStop(1, 'rgba(5, 10, 30, 0.75)');
    g.fillStyle = shade;
    g.fillRect(0, h - s * 0.3, w, s * 0.3);
    const tall = s * 0.05, scale = tall / LOGO_BOX[3], foot = h - margin - small * 2, size = s * 0.025;
    const top = foot - size * 1.8 - tall;
    g.save();
    g.translate(margin, top);
    g.scale(scale, scale);
    g.translate(-LOGO_BOX[0], -LOGO_BOX[1]);
    g.fillStyle = '#ffffff';
    g.fill(new Path2D(LOGO_PATH), 'evenodd');
    g.restore();
    g.fillStyle = '#5b83ff';
    g.font = `900 ${tall * 0.66}px Orbitron, sans-serif`;
    g.letterSpacing = `${tall * 0.22}px`;
    g.fillText('DRIVE', margin + LOGO_BOX[2] * scale + tall * 0.4, top + tall);
    g.letterSpacing = '0px';
    g.fillStyle = '#ffffff';
    fit(line, (px) => `600 ${px}px "JetBrains Mono", monospace`, size);
    g.fillText(line, margin, foot);
  }
  if (credit) {
    g.fillStyle = 'rgba(255, 255, 255, 0.72)';
    g.shadowColor = 'rgba(0, 0, 0, 0.8)';
    g.shadowBlur = small * 0.5;
    g.textAlign = 'center';
    fit(credit, (px) => `400 ${px}px "JetBrains Mono", monospace`, small);
    g.fillText(credit, w / 2, h - small * 0.9);
  }
}

/**
 * `elements` are the photo panel's. `resize` puts the screen's size back after a picture is
 * taken, `confine(position)` moves a camera position out of the ground and fences, `step(seconds)`
 * moves the replay, and `words()` gives the caption's line, the map credit and the file's name.
 */
export function createPhoto({ renderer, scene, camera, effects, canvas, elements, resize, confine, step, words }) {
  const { root, frame, bar, credit, format: formatButton, lens: lensButton, caption: captionButton, blur: blurButton, save: saveButton } = elements;
  const target = new THREE.Vector3();
  let on = false, yaw = 0, pitch = 0.2, distance = 8, shotFov = 60, fov = 60;
  let format = 0, lens = 0, caption = true, blur = false;
  let crop = { x: 0, y: 0, w: 1, h: 1 };

  function label() {
    formatButton.textContent = FORMATS[format][0];
    lensButton.textContent = `Lens: ${LENSES[lens][0]}`;
    captionButton.setAttribute('aria-pressed', caption);
    blurButton.setAttribute('aria-pressed', blur);
  }
  // the largest frame of the chosen shape in the room the panel and the map credit leave: above
  // the panel, or beside it on a phone held sideways, where the panel stands at the side
  function layout() {
    const gap = 12, aspect = FORMATS[format][1];
    const panel = bar.getBoundingClientRect(), side = panel.left > innerWidth / 2;
    const note = credit.getBoundingClientRect(), above = note.height > 0 && note.bottom < innerHeight / 2;
    const top = above ? note.bottom + gap / 2 : gap, right = side ? panel.left - gap : innerWidth - gap;
    const bottom = side ? innerHeight - (above ? gap : note.height + gap) : panel.top - gap;
    const h = Math.max(60, Math.min(bottom - top, (right - gap) / aspect)), w = h * aspect;
    crop = { x: gap + Math.max(0, right - gap - w) / 2, y: top + Math.max(0, bottom - top - h) / 2, w, h };
    Object.assign(frame.style, { left: `${crop.x}px`, top: `${crop.y}px`, width: `${crop.w}px`, height: `${crop.h}px` });
  }
  // the screen is a window into a wider view, so that what the camera looks at is mid-frame
  const offset = () => [innerWidth / 2 - (crop.x + crop.w / 2), innerHeight / 2 - (crop.y + crop.h / 2)];

  const turn = (dyaw, dpitch) => {
    yaw += dyaw;
    pitch = clamp(pitch + dpitch, 0.015, 1.45);
  };
  const dolly = (k) => {
    distance = clamp(distance * k, 3, 250);
  };

  function picture(speed) {
    const [ox, oy] = offset();
    const scale = SHORT / Math.min(crop.w, crop.h);
    const w = Math.round(crop.w * scale), h = Math.round(crop.h * scale);
    camera.setViewOffset(innerWidth, innerHeight, ox + crop.x, oy + crop.y, crop.w, crop.h);
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    effects.setSize(w, h, 1);
    effects.render(scene, camera, blur ? speed : 0, 0);
    const sheet = document.createElement('canvas');
    sheet.width = w;
    sheet.height = h;
    const g = sheet.getContext('2d');
    g.drawImage(canvas, 0, 0); // at once: the canvas is wiped when the browser next paints it
    resize();
    const { line, credit } = words();
    dress(g, w, h, { caption, line, credit });
    return jpeg(sheet);
  }

  let telling = 0, followed = 0; // followed: the speed of the car in the picture, in m/s
  async function save() {
    if (!on) return;
    const said = await keep(picture(followed), words().filename);
    if (!said) return;
    saveButton.textContent = said;
    clearTimeout(telling);
    telling = setTimeout(() => { saveButton.textContent = 'Save photo'; }, 2000);
  }

  // drag to walk round the car, two fingers or the wheel to come closer
  const fingers = new Map();
  let spread = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (!on) return;
    canvas.setPointerCapture?.(e.pointerId);
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    spread = 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    const was = fingers.get(e.pointerId);
    if (!on || !was) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 1) return turn((was[0] - e.clientX) * 0.007, (e.clientY - was[1]) * 0.005);
    const [a, b] = [...fingers.values()];
    const apart = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (spread && apart) dolly(spread / apart);
    spread = apart;
  });
  for (const end of ['pointerup', 'pointercancel']) {
    canvas.addEventListener(end, (e) => {
      fingers.delete(e.pointerId);
      spread = 0;
    });
  }
  canvas.addEventListener('wheel', (e) => {
    if (!on) return;
    e.preventDefault();
    dolly(Math.exp(e.deltaY * (e.deltaMode ? 0.05 : 0.0015)));
  }, { passive: false });
  addEventListener('keydown', (e) => {
    if (!on || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('button')) return;
    if (e.key === '+' || e.key === '=') dolly(1 / 1.15);
    else if (e.key === '-') dolly(1.15);
    else if (e.key === '[') step(-0.1);
    else if (e.key === ']') step(0.1);
    else if (e.key === 'Enter' && !e.repeat) save();
    else return;
    e.preventDefault();
  });
  addEventListener('resize', () => on && layout());

  const press = {
    format: () => { format = (format + 1) % FORMATS.length; label(); layout(); },
    // another lens, moved in or out so that the car stays the size it was
    lens: () => {
      lens = (lens + 1) % LENSES.length;
      const next = LENSES[lens][1] ?? shotFov;
      distance = clamp((distance * half(fov)) / half(next), 3, 250);
      fov = next;
      label();
    },
    caption: () => { caption = !caption; label(); },
    blur: () => { blur = !blur; label(); },
    back: () => step(-0.1),
    forward: () => step(0.1),
    save,
  };

  return {
    get on() { return on; },
    press,
    turn,
    dolly,
    /**
     * Opens on the shot that is on screen. `car` is where the one in the picture stands and `psi`
     * the way it faces; `moving` says the shot was streaking with speed. From inside the car there
     * is nothing to walk round, so it starts off its front corner instead.
     */
    enter({ car, psi, moving, size = 1 }) {
      target.copy(car).y += 0.55;
      const away = camera.position.clone().sub(target);
      distance = away.length();
      yaw = Math.atan2(away.x, away.z);
      pitch = Math.asin(clamp(away.y / Math.max(distance, 1e-3), -1, 1));
      shotFov = fov = camera.fov;
      if (distance < 3.8) { // (or on its roof: the truck's camera)
        [distance, pitch, yaw, shotFov, fov] = [7.5 + 10 * Math.max(0, size - 1), 0.17, psi + 0.65, 42, 42]; // further off for the truck
      }
      pitch = clamp(pitch, 0.015, 1.45);
      distance = clamp(distance, 3, 250);
      lens = 0;
      blur = moving;
      on = true;
      root.hidden = false;
      saveButton.textContent = 'Save photo';
      label();
      layout();
      // a car too small in the frame makes a poor picture: no more than 9 m across it to start with
      // (the truck is given more, to fit)
      distance = Math.min(distance, Math.max(3, (9 * Math.max(1, size) * innerHeight) / (crop.w * 2 * half(fov))));
      document.fonts?.load('900 40px Orbitron');
      document.fonts?.load('600 40px "JetBrains Mono"');
    },
    exit() {
      if (!on) return;
      on = false;
      fingers.clear();
      root.hidden = true;
      camera.clearViewOffset();
    },
    /** Each frame: puts the camera where you have walked it to, round `car`, going at `speed`. */
    aim(car, speed) {
      followed = speed;
      target.copy(car).y += 0.55;
      camera.position.set(
        target.x + distance * Math.cos(pitch) * Math.sin(yaw),
        target.y + distance * Math.sin(pitch),
        target.z + distance * Math.cos(pitch) * Math.cos(yaw),
      );
      confine(camera.position);
      camera.up.set(0, 1, 0);
      camera.lookAt(target);
      camera.fov = fov;
      camera.near = 0.5;
      const [ox, oy] = offset();
      camera.setViewOffset(innerWidth, innerHeight, ox, oy, innerWidth, innerHeight);
    },
    /** How much the picture streaks on screen, the same as the one that will be saved. */
    rush: () => (blur ? followed : 0),
  };
}
