// The Eifel lap's landmarks: graffiti sprayed on the tarmac of a few straights. data/eifel.json
// says where each run is (tools/build-eifel.py), as [x, y, z, w, rx, rz, ...] — points along the
// road with its half-width and right-hand normal — and they are painted here, flat on the asphalt.
import * as THREE from 'three';

export const EIFEL_LANDMARKS = { graffiti };

// A strip along the run, from `left` to `right` metres off the middle, `lift` above the tarmac.
function strip(points, left, right, lift, pos, uv) {
  for (let i = 0; i + 1 < points.length; i++) {
    const corner = (p, off) => [p.x + p.rx * off, p.y + lift, p.z + p.rz * off];
    const a = points[i], b = points[i + 1];
    pos.push(...corner(a, left), ...corner(a, right), ...corner(b, right),
             ...corner(a, left), ...corner(b, right), ...corner(b, left));
    const s = i * 4;
    uv.push(left, s, right, s, right, s + 4, left, s, right, s + 4, left, s + 4);
  }
}

// Spray paint on the asphalt: tags and throw-ups in white, red and yellow, mostly transparent.
function graffiti(kit, { road }) {
  const points = Array.from({ length: road.length / 6 }, (_, i) => ({
    x: road[6 * i], y: road[6 * i + 1], z: road[6 * i + 2], w: road[6 * i + 3],
    rx: road[6 * i + 4], rz: road[6 * i + 5],
  }));
  const art = kit.canvasTexture(256, 256, true);
  art.texture.wrapS = THREE.RepeatWrapping;
  art.texture.wrapT = THREE.RepeatWrapping;
  kit.painters.push((p) => {
    const { ctx, texture } = art;
    const rnd = kit.random(23);
    ctx.clearRect(0, 0, 256, 256);
    const inks = ['#f2f2f2', '#e8e8e8', '#d94f3d', '#e8c832', '#f2f2f2', '#3d6fd9'];
    for (let tag = 0; tag < 7; tag++) {
      const ink = inks[tag % inks.length], cx = 20 + rnd() * 216, cy = 30 + rnd() * 200;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((rnd() - 0.5) * 0.5);
      ctx.globalAlpha = 0.55 + rnd() * 0.35;
      ctx.strokeStyle = ink;
      ctx.fillStyle = ink;
      ctx.lineWidth = 3 + rnd() * 3;
      ctx.lineCap = 'round';
      if (tag % 2) { // a throw-up: a fat bubble outline with a fill
        ctx.beginPath();
        ctx.ellipse(0, 0, 18 + rnd() * 26, 10 + rnd() * 12, 0, 0, 7);
        ctx.stroke();
        ctx.globalAlpha *= 0.5;
        ctx.fill();
      } else { // a scribbled tag
        ctx.beginPath();
        for (let k = -3; k <= 3; k++) {
          const x = k * (6 + rnd() * 4), y = (rnd() - 0.5) * 22;
          k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-16, 12 + rnd() * 6);
        ctx.lineTo(18, 10 + rnd() * 8);
        ctx.stroke();
      }
      // drips
      ctx.globalAlpha = 0.5;
      for (let d = 0; d < 4; d++) ctx.fillRect((rnd() - 0.5) * 30, 12 + rnd() * 10, 1.5, 3 + rnd() * 9);
      ctx.restore();
    }
    // a few scuffs and old paint marks
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 60; i++) ctx.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 8, 1 + rnd() * 3);
    ctx.globalAlpha = 1;
    texture.needsUpdate = true;
  });
  art.texture.repeat.set(1 / 8, 1 / 6); // one tile of tags every 8 m across, 6 m along
  const pos = [], uv = [];
  const w = points[0].w - kit.track.margin - 1.0; // the tarmac, inside the white lines
  strip(points, -w, w, 0.012, pos, uv);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  kit.add(g, new THREE.MeshBasicMaterial({
    map: art.texture, transparent: true, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
  }));
}
