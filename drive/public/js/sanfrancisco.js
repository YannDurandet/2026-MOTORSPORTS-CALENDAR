// San Francisco's Palace of Fine Arts, at its OpenStreetMap footprint.
// The rotunda and colonnade are simplified game shapes, not a survey drawing.
import * as THREE from 'three';
import { solidColours, block } from './domain.js';

export const SANFRANCISCO_LANDMARKS = { palace };

function palace(kit, { x, y, z, ring, height = 48 }) {
  const made = solidColours(kit);
  const points = Array.from({ length: ring.length / 2 }, (_, i) => new THREE.Vector2(ring[2 * i], ring[2 * i + 1]));
  const xs = points.map((p) => p.x), zs = points.map((p) => p.y);
  const radius = Math.min(14, Math.max(8, Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) * 0.22));
  const base = y + 1.5;

  // The mapped building sits on a low plinth; the columns follow its actual outline.
  made.into('portlandShade', block(ring, y - 1, base));
  const colonnade = Math.min(12, height * 0.25);
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const length = a.distanceTo(b);
    if (length < 3) return;
    const dx = (b.x - a.x) / length, dz = (b.y - a.y) / length;
    const yaw = Math.atan2(dx, dz), bays = Math.max(1, Math.round(length / 6));
    for (let k = 0; k <= bays; k++) {
      const t = k / bays, px = a.x + (b.x - a.x) * t, pz = a.y + (b.y - a.y) * t;
      made.into('portland', new THREE.CylinderGeometry(0.38, 0.52, colonnade, 8).translate(px, base + colonnade / 2, pz));
    }
    made.box('portland', 1.0, 1.1, length + 0.4, (a.x + b.x) / 2, base + colonnade, (a.y + b.y) / 2, yaw);
  });

  // The central rotunda: a drum, a ring of columns, an entablature and a shallow dome.
  const shaft = height * 0.55, drum = radius * 0.72;
  made.into('portlandShade', new THREE.CylinderGeometry(drum, drum, shaft, 32).translate(x, base + shaft / 2, z));
  for (let k = 0; k < 16; k++) {
    const angle = (k / 16) * Math.PI * 2, px = x + Math.cos(angle) * radius * 0.9, pz = z + Math.sin(angle) * radius * 0.9;
    made.into('portland', new THREE.CylinderGeometry(0.5, 0.68, shaft, 10).translate(px, base + shaft / 2, pz));
  }
  made.into('portland', new THREE.CylinderGeometry(radius + 0.8, radius + 0.8, 2, 32).translate(x, base + shaft + 1, z));
  const domeHeight = height * 0.2;
  const dome = new THREE.SphereGeometry(1, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  made.into('dome', dome.scale(radius, domeHeight, radius).translate(x, base + shaft + 2, z));
  const cupola = height * 0.08;
  made.into('portland', new THREE.CylinderGeometry(1.1, 1.5, cupola, 12).translate(x, base + shaft + 2 + domeHeight + cupola / 2, z));
  made.into('portlandShade', new THREE.ConeGeometry(1.5, 2.2, 12).translate(x, base + shaft + 2 + domeHeight + cupola + 1.1, z));
  made.build();
}
