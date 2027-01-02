// The cars you can take out. Each drives by its own numbers, changes gear and sounds its own way,
// and is looked out of from its own seat; the shapes are car.js and closed.js. No three.js.
//
// `formula` is the original: its driving numbers must not change without raising BUILD
// (telemetry.js), or old laps replay wrong.
//
// A `parked` car is off the menus for now but whole: take the flag away to bring it back. Like a
// parked track it still opens by link (?car=truck).
//
// Cars of one `group` stand together in the menu, with a line between the groups.

// where the tyres touch, [metres left of the middle, metres ahead]: fl, fr, rl, rr
const wheels = (x, front, rear) => [[x, front], [-x, front], [x, rear], [-x, rear]];

export const CARS = {
  formula: {
    group: 'formula',
    name: 'Formula Sr',
    about: 'Open wheels and big wings: the sharpest of the lot.',
    power: 780,        // W per kg
    maxDrive: 13,      // m/s² the rear tyres can put down
    drag: 0.00125,     // air, times speed²
    rolling: 0.35,     // m/s²
    engineBrake: 2.5,  // m/s² with no pedal held
    runoffDrag: 3,     // m/s² more when out on a run-off
    brake: 26,         // m/s²
    brakeAero: 0.0025, // extra braking, times speed²
    reverse: 7,        // m/s²
    maxReverse: 12,    // m/s
    mu: 1.35,          // tyre grip
    downforce: 0.0012, // extra load, times speed²
    steerRate: 5,      // how fast a held key reaches full lock, per second
    turnIn: 12,        // how quickly the car takes up the turn asked of it, per second
    minRadius: 7,      // m, the tightest turn at walking pace
    radius: 1.0,       // half the car's width, for the barriers
    probe: 1.8,        // how far ahead and behind the middle the barriers are felt
    bounce: 0.2,
    wallBite: 0.025,   // share of the speed a hit takes, for each m/s into the barrier
    wallMost: 0.5,     // but never more than this much at once
    scrape: 1.2,       // and this share a second while dragging along it
    spring: 28,        // rad/s, how fast the body follows the ground
    damping: 0.38,     // of 1, how soon it stops bouncing
    spinSide: 10,      // m/s sliding sideways that spins it, and a little more the faster you go
    tow: 0.3,          // share of the air it is spared close behind another car
    top: 84,           // m/s, about where the air stops it
    wheels: wheels(0.8, 1.75, -1.65),
    gears: [0, 95, 135, 170, 205, 235, 265, 285, 310], // km/h where each gear starts, and the last ends
    engine: { cylinders: 6, idle: 4200, max: 12200, tone: 1, rough: 0.35, lope: 0, sub: 1, whistle: 1, bright: 1 }, // screams
    views: {
      tv: { at: [0, 1.22, -0.78], to: [0, 0.45, 12], fov: 60, widen: 12, near: 0.2 },
      cockpit: { at: [0, 0.805, 0.03], to: [0, -0.7, 14], fov: 62, widen: 8, near: 0.1 },
    },
  },
  junior: {
    group: 'formula',
    name: 'Formula Jr',
    about: 'A small single-seater with modest wings: slower than the Formula Sr, quicker than a GT through the bends.',
    size: 0.92, // a little smaller than the formula, so the garage camera comes in close
    power: 400, maxDrive: 9, drag: 0.0013, rolling: 0.38, engineBrake: 2.4, runoffDrag: 3,
    brake: 24, brakeAero: 0.0015, reverse: 6, maxReverse: 10, mu: 1.34, downforce: 0.001,
    steerRate: 5.5, turnIn: 13, minRadius: 6, radius: 0.9, probe: 1.65,
    bounce: 0.2, wallBite: 0.025, wallMost: 0.5, scrape: 1.2, spring: 30, damping: 0.42,
    spinSide: 10, tow: 0.25, top: 66,
    wheels: wheels(0.78, 1.6, -1.5),
    gears: [0, 80, 120, 160, 200, 240],
    engine: { cylinders: 4, idle: 3000, max: 11000, tone: 1.1, rough: 0.4, lope: 0.05, sub: 0.8, whistle: 0.8, turbo: true, bright: 0.4 },
    views: {
      tv: { at: [0, 1.15, -0.7], to: [0, 0.4, 12], fov: 60, widen: 12, near: 0.2 },
      cockpit: { at: [0, 0.78, 0.05], to: [0, -0.6, 14], fov: 62, widen: 8, near: 0.1 },
    },
  },
  prototype: {
    group: 'sports',
    name: 'Prototype',
    about: 'An endurance racer: the fastest down the straights, and calm about it.',
    power: 820, maxDrive: 11.5, drag: 0.00095, rolling: 0.35, engineBrake: 2.2, runoffDrag: 3,
    brake: 24, brakeAero: 0.0028, reverse: 7, maxReverse: 12, mu: 1.32, downforce: 0.0013,
    steerRate: 4.2, turnIn: 10, minRadius: 7.5, radius: 1.02, probe: 1.95,
    bounce: 0.2, wallBite: 0.022, wallMost: 0.5, scrape: 1.1, spring: 24, damping: 0.44,
    spinSide: 10, tow: 0.3, top: 93,
    wheels: wheels(0.86, 1.55, -1.45),
    gears: [0, 100, 150, 195, 240, 280, 315, 345],
    engine: { cylinders: 8, idle: 3000, max: 9000, tone: 0.85, rough: 0.3, lope: 0, sub: 1, whistle: 1.8, bright: 0.6 },
    views: {
      tv: { at: [0, 1.45, -0.7], to: [0, 0.4, 12], fov: 60, widen: 12, near: 0.2 },
      cockpit: { at: [0.17, 0.93, -0.08], to: [0.13, 0.52, 14], fov: 64, widen: 8, near: 0.08 },
    },
  },
  gt: {
    group: 'sports',
    name: 'GT',
    about: 'A road-going shape with a big wing: softer, slower and happy to slide.',
    power: 540, maxDrive: 10, drag: 0.0014, rolling: 0.4, engineBrake: 2.8, runoffDrag: 3,
    brake: 21, brakeAero: 0.0012, reverse: 7, maxReverse: 12, mu: 1.3, downforce: 0.0006,
    steerRate: 4.4, turnIn: 10, minRadius: 6.8, radius: 1.0, probe: 1.75,
    bounce: 0.22, wallBite: 0.022, wallMost: 0.5, scrape: 1.1, spring: 20, damping: 0.34,
    spinSide: 11, tow: 0.25, top: 71,
    wheels: wheels(0.84, 1.36, -1.34),
    gears: [0, 80, 120, 155, 190, 225, 265],
    engine: { cylinders: 6, idle: 1800, max: 8600, tone: 0.92, rough: 0.45, lope: 0.06, sub: 1.1, whistle: 0 },
    views: {
      tv: { at: [0, 1.6, -0.75], to: [0, 0.5, 12], fov: 60, widen: 12, near: 0.2 },
      cockpit: { at: [0.33, 1.15, -0.28], to: [0.3, 0.88, 12], fov: 62, widen: 8, near: 0.08 },
    },
  },
  stock: {
    group: 'stock',
    name: 'Stock',
    about: 'A heavy V8 saloon: it slides, it drafts like mad, and it loves the oval.',
    power: 720, maxDrive: 9.5, drag: 0.00118, rolling: 0.4, engineBrake: 2.4, runoffDrag: 3,
    brake: 18, brakeAero: 0.0008, reverse: 7, maxReverse: 12, mu: 1.18, downforce: 0.0005,
    steerRate: 4.4, turnIn: 10, minRadius: 7.2, radius: 1.05, probe: 1.9,
    bounce: 0.25, wallBite: 0.02, wallMost: 0.45, scrape: 1.0, spring: 17, damping: 0.32,
    spinSide: 12, tow: 0.45, top: 83,
    wheels: wheels(0.87, 1.46, -1.46),
    gears: [0, 110, 170, 230, 320],
    engine: { cylinders: 8, idle: 1500, max: 9200, tone: 0.62, rough: 0.6, lope: 0.28, sub: 1.5, whistle: 0 },
    views: {
      tv: { at: [0, 1.76, -0.85], to: [0, 0.55, 12], fov: 60, widen: 12, near: 0.2 },
      cockpit: { at: [0.38, 1.29, -0.3], to: [0.34, 1.0, 12], fov: 62, widen: 8, near: 0.08 },
    },
  },
  rally: {
    parked: true,
    name: 'Rally',
    about: 'A turbo hatchback on four driven wheels, with a handbrake: Space.',
    power: 600, maxDrive: 12.5, drag: 0.00165, rolling: 0.42, engineBrake: 2.6, runoffDrag: 1.5,
    brake: 21, brakeAero: 0.0007, reverse: 7, maxReverse: 12, mu: 1.28, downforce: 0.0005,
    steerRate: 5.2, turnIn: 11, minRadius: 6, radius: 0.95, probe: 1.7,
    rotate: 1.2,      // of what the tyres can hold, what full lock asks for (1.05 if unsaid): it drifts
    loose: 0.4,        // of what grass and gravel take from the others, the share they take from this
    // pulled, the back end lets go: what full lock then asks for, the share of the grip still
    // holding it sideways, and m/s² of scrubbing
    handbrake: { turn: 1.9, grip: 0.45, drag: 3 },
    bounce: 0.24, wallBite: 0.022, wallMost: 0.5, scrape: 1.1, spring: 16, damping: 0.36,
    spinSide: 14, tow: 0.3, top: 70,
    wheels: wheels(0.78, 1.3, -1.25),
    gears: [0, 65, 100, 130, 160, 195, 255],
    engine: { cylinders: 5, idle: 1600, max: 8500, tone: 1.05, rough: 0.55, lope: 0.14, sub: 1.1, whistle: 2.4, turbo: true },
    views: {
      tv: { at: [0, 1.98, -0.8], to: [0, 0.6, 12], fov: 60, widen: 12, near: 0.2 }, // over the roof scoop
      cockpit: { at: [0.36, 1.22, -0.2], to: [0.33, 0.96, 12], fov: 62, widen: 8, near: 0.08 },
    },
  },
  classic: {
    parked: true,
    name: 'Classic',
    about: 'Nineteen-sixties and no wings: it wants patience, and drifts if you have it.',
    line: { grip: 0.88, braking: 0.8 }, // no wings: the pilot keeps more in hand
    power: 560, maxDrive: 8.6, drag: 0.001, rolling: 0.35, engineBrake: 2.6, runoffDrag: 3,
    brake: 17, brakeAero: 0.0002, reverse: 7, maxReverse: 12, mu: 1.18, downforce: 0.0001,
    steerRate: 4.6, turnIn: 9, minRadius: 6.6, radius: 0.9, probe: 1.7,
    bounce: 0.26, wallBite: 0.024, wallMost: 0.5, scrape: 1.1, spring: 15, damping: 0.3,
    spinSide: 13, tow: 0.4, top: 80,
    wheels: wheels(0.73, 1.3, -1.25),
    gears: [0, 90, 140, 190, 240, 300],
    engine: { cylinders: 8, idle: 2400, max: 10000, tone: 1.12, rough: 0.55, lope: 0.1, sub: 1.2, whistle: 0, metal: 0.5 }, // mechanical
    views: {
      tv: { at: [0, 1.38, -0.78], to: [0, 0.5, 12], fov: 60, widen: 12, near: 0.2 },
      cockpit: { at: [0, 0.99, -0.2], to: [0, 0.28, 12], fov: 64, widen: 8, near: 0.08 },
    },
  },
  kart: {
    group: 'kart',
    kart: true, // a kart track's season is the kart tracks by default
    name: 'Kart',
    about: 'Tiny, slow and pin-sharp: it turns on a coin and feels faster than it is.',
    size: 0.55, // of the others' length, so the garage camera comes in close
    power: 230, maxDrive: 7.5, drag: 0.0033, rolling: 0.35, engineBrake: 2.2, runoffDrag: 2,
    brake: 15, brakeAero: 0, reverse: 4, maxReverse: 6, mu: 1.55, downforce: 0,
    steerRate: 7, turnIn: 18, minRadius: 3.5, radius: 0.7, probe: 0.9,
    bounce: 0.3, wallBite: 0.025, wallMost: 0.5, scrape: 1.2, spring: 34, damping: 0.5,
    spinSide: 9, tow: 0.35, top: 40,
    wheels: wheels(0.56, 0.53, -0.52),
    gears: [0, 150],
    engine: { cylinders: 2, idle: 2600, max: 14500, tone: 1.3, rough: 0.6, lope: 0.08, sub: 0.3, whistle: 0, twoStroke: true, bright: 0.3 }, // buzzes
    views: {
      tv: { at: [0, 1.35, -2.2], to: [0, 0.2, 9], fov: 62, widen: 12, near: 0.15 }, // just behind your head
      cockpit: { at: [0, 0.87, -0.3], to: [0, -1.6, 10], fov: 66, widen: 8, near: 0.06 },
    },
  },
  rental: {
    parked: true,
    kart: true,
    name: 'Rental kart',
    about: 'The kart with the governor on: flat out at 70, and the same manners as the other.',
    size: 0.55, // of the others' length, so the garage camera comes in close
    power: 31, maxDrive: 7.5, drag: 0.0033, rolling: 0.35, engineBrake: 2.2, runoffDrag: 2,
    brake: 15, brakeAero: 0, reverse: 4, maxReverse: 6, mu: 1.55, downforce: 0,
    steerRate: 7, turnIn: 18, minRadius: 3.5, radius: 0.7, probe: 0.9,
    bounce: 0.3, wallBite: 0.025, wallMost: 0.5, scrape: 1.2, spring: 34, damping: 0.5,
    spinSide: 9, tow: 0.35, top: 70 / 3.6, // km/h, where the air stops it
    wheels: wheels(0.56, 0.53, -0.52),
    gears: [0, 70],
    engine: { cylinders: 2, idle: 2600, max: 14500, tone: 1.3, rough: 0.6, lope: 0.08, sub: 0.3, whistle: 0, twoStroke: true, bright: 0.3 }, // buzzes
    views: {
      tv: { at: [0, 1.35, -2.2], to: [0, 0.2, 9], fov: 62, widen: 12, near: 0.15 }, // just behind your head
      cockpit: { at: [0, 0.87, -0.3], to: [0, -1.6, 10], fov: 66, widen: 8, near: 0.06 },
    },
  },
  truck: {
    parked: true,
    name: 'Truck',
    about: 'Five tonnes of shove, slow to turn, flat out at 160. H honks.',
    size: 1.45, high: 1.4,
    power: 240, maxDrive: 6, drag: 0.0011, rolling: 0.5, engineBrake: 3, runoffDrag: 2,
    brake: 13, brakeAero: 0, reverse: 4, maxReverse: 6, mu: 1.15, downforce: 0.0001,
    steerRate: 3.4, turnIn: 6.5, minRadius: 8.5, radius: 1.25, probe: 2.9,
    inertia: 7, // m², long and heavy: walls and other trucks turn it round less (physics.js)
    apart: 3, // m between the middles of two side by side, in a race (race.js)
    limit: 160 / 3.6, // m/s: the governor, as in the European championship (FIA Appendix J, art. 290)
    bounce: 0.15, wallBite: 0.016, wallMost: 0.35, scrape: 0.8, spring: 10, damping: 0.32,
    spinSide: 9, tow: 0.35, top: 160 / 3.6,
    wheels: wheels(1.02, 1.85, -1.75),
    gears: [0, 20, 36, 52, 70, 88, 108, 130, 165],
    engine: { cylinders: 6, idle: 700, max: 2600, tone: 0.45, rough: 0.8, lope: 0.18, sub: 1.8, whistle: 1.6, turbo: true, horn: [233, 294] },
    chase: { back: 11.5, up: 4.3, aim: 1.6 }, // the camera behind stands further off, and higher
    look: { at: [0, 3.5, -5], to: [0, 1.2, -24], fov: 68, widen: 6, near: 0.5 },
    views: {
      tv: { at: [0, 3.25, 2.4], to: [0, 0.6, 14], fov: 62, widen: 12, near: 0.2 }, // on the roof
      cockpit: { at: [0.55, 2.14, 2.24], to: [0.45, 0.7, 14], fov: 62, widen: 8, near: 0.08 },
    },
  },
  bike: {
    parked: true,
    name: 'Bike',
    about: 'Two wheels: all go out of a bend, patient going in.',
    size: 0.6, high: 0.66, // the garage camera looks higher: the rider sits up for such a short thing
    power: 820, maxDrive: 10.5, drag: 0.00122, rolling: 0.35, engineBrake: 3.2, runoffDrag: 3.5,
    brake: 16, brakeAero: 0.0002, reverse: 3, maxReverse: 4, mu: 1.38, downforce: 0.00006,
    steerRate: 3.8, turnIn: 8, minRadius: 5, radius: 0.55, probe: 1.1,
    inertia: 2.6, apart: 1.8, // narrow: they run side by side, and three abreast
    bounce: 0.15, wallBite: 0.03, wallMost: 0.55, scrape: 1.4, spring: 26, damping: 0.4,
    spinSide: 8, tow: 0.35, top: 87,
    line: { grip: 0.86, braking: 0.78 }, // nothing presses it down: the pilot keeps more in hand
    wheels: wheels(0.06, 0.72, -0.68),
    gears: [0, 100, 150, 190, 230, 265, 320],
    engine: { cylinders: 4, idle: 2200, max: 17500, tone: 1.25, rough: 0.35, lope: 0.04, sub: 0.5, whistle: 0, bright: 0.5 },
    chase: { back: 4.2, up: 1.75, aim: 0.75 },
    look: { at: [0, 1.6, -2.8], to: [0, 0.8, -24], fov: 68, widen: 6, near: 0.3 },
    views: {
      tv: { at: [0, 1.95, -1.1], to: [0, 0.6, 12], fov: 62, widen: 12, near: 0.15 }, // over your shoulder
      cockpit: { at: [0, 1.38, -0.2], to: [0, 0.5, 10], fov: 70, widen: 8, near: 0.05 }, // between your arms
    },
  },
  drift: {
    parked: true,
    name: 'Drift',
    about: 'Rear-drive and tail-happy: full lock, or Space, holds a slide — not a spin.',
    power: 700, maxDrive: 12, drag: 0.0013, rolling: 0.38, engineBrake: 2.6, runoffDrag: 3,
    brake: 22, brakeAero: 0.001, reverse: 7, maxReverse: 12, mu: 1.24, downforce: 0.0004,
    steerRate: 6, turnIn: 12, minRadius: 6.5, radius: 1.0, probe: 1.8,
    rotate: 1.3,      // of what the tyres can hold, what full lock asks for: the tail steps out
    // pulled, the back end lets go wide: what full lock then asks for, the share of the grip
    // still holding it sideways, and m/s² of scrubbing
    handbrake: { turn: 2.2, grip: 0.35, drag: 4 },
    bounce: 0.22, wallBite: 0.022, wallMost: 0.5, scrape: 1.1, spring: 22, damping: 0.36,
    spinSide: 20,     // m/s sideways that spins it: a held slide is nowhere near
    tow: 0.3, top: 80,
    wheels: wheels(0.85, 1.45, -1.4),
    gears: [0, 90, 135, 175, 215, 255, 295],
    engine: { cylinders: 6, idle: 1400, max: 9500, tone: 0.9, rough: 0.5, lope: 0.2, sub: 1.2, whistle: 1.5, turbo: true },
    views: {
      tv: { at: [0, 1.55, -0.78], to: [0, 0.45, 12], fov: 60, widen: 12, near: 0.2 },
      cockpit: { at: [0.33, 1.02, -0.25], to: [0.3, 0.75, 12], fov: 62, widen: 8, near: 0.08 },
    },
  },
  prewar: {
    parked: true,
    name: 'Thirties',
    about: 'A nineteen-thirties Grand Prix car: skinny tyres, drum brakes, no wings. Brake early.',
    size: 1.12, // longer than the others, so the garage camera stands back
    line: { grip: 0.85, braking: 0.75 }, // no wings: the pilot keeps more in hand
    power: 520, maxDrive: 9.5, drag: 0.0011, rolling: 0.4, engineBrake: 2.8, runoffDrag: 3.5,
    brake: 14, brakeAero: 0, reverse: 5, maxReverse: 8, mu: 1.16, downforce: 0,
    steerRate: 4.6, turnIn: 9, minRadius: 7, radius: 0.88, probe: 1.8,
    bounce: 0.3, wallBite: 0.026, wallMost: 0.5, scrape: 1.2, spring: 12, damping: 0.26,
    spinSide: 11, tow: 0.4, top: 76,
    wheels: wheels(0.62, 1.35, -1.3),
    gears: [0, 85, 135, 185, 240, 275],
    engine: { cylinders: 8, idle: 1800, max: 7200, tone: 1.2, rough: 0.7, lope: 0.12, sub: 1.6, whistle: 0, metal: 1 }, // rough and mechanical
    views: {
      tv: { at: [0, 1.5, -0.85], to: [0, 0.45, 12], fov: 60, widen: 12, near: 0.2 },
      cockpit: { at: [0, 0.95, -0.1], to: [0, 0.25, 12], fov: 64, widen: 8, near: 0.08 },
    },
  },
  buggy: {
    parked: true,
    name: 'Buggy',
    about: 'An off-road buggy on knobbly tyres: grass and gravel barely slow it down.',
    power: 480, maxDrive: 10.5, drag: 0.0021, rolling: 0.55, engineBrake: 2.4, runoffDrag: 0.6,
    brake: 16, brakeAero: 0, reverse: 6, maxReverse: 10, mu: 1.22, downforce: 0,
    loose: 0.08,        // of what grass and gravel take from the others, the share they take from this
    steerRate: 5.5, turnIn: 11, minRadius: 5.5, radius: 0.95, probe: 1.7,
    bounce: 0.3, wallBite: 0.024, wallMost: 0.5, scrape: 1.2, spring: 18, damping: 0.42,
    spinSide: 16, tow: 0.3, top: 60,
    wheels: wheels(0.82, 1.25, -1.2),
    gears: [0, 60, 95, 130, 170, 215],
    engine: { cylinders: 4, idle: 1100, max: 6500, tone: 0.7, rough: 0.75, lope: 0.3, sub: 1.6, whistle: 1.2, turbo: true },
    views: {
      tv: { at: [0, 2.0, -0.9], to: [0, 0.6, 12], fov: 60, widen: 12, near: 0.2 },
      cockpit: { at: [0, 1.05, -0.1], to: [0, 0.5, 12], fov: 66, widen: 8, near: 0.08 },
    },
  },
};

export const DEFAULT_CAR = 'formula';
/** The cars you can pick, in the menu's order. */
export const carMenu = () => Object.keys(CARS).filter((cls) => !CARS[cls].parked);
/** The numbers of a car (the formula's if it has none, or one we no longer make). */
export const specOf = (car) => CARS[car?.cls] ?? CARS[DEFAULT_CAR];
