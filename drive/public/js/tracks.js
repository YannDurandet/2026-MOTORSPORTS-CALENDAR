// The tracks, in the order the menu shows them. To add one: an entry here and its data file in
// public/data/ (an oval is built by track.js instead), then `node drive/tools/outlines.mjs` for the shape on its menu card.
//
// `name` is the circuit's, `short` the card's. `rev` goes up when a layout changes, so that times
// set on the old one don't count. `fog` is where it starts and ends, in metres. A `parked` track
// is off the menu but still opens at ?track=… `palette` lays colours over theme.js's, by theme.
import { CARS } from './cars.js';
import { TOKYO_PALETTE } from './tokyo-palette.js';
import { NICE_PALETTE } from './nice-palette.js';
import { NEWYORK_PALETTE } from './newyork-palette.js';
import { RIO_PALETTE } from './rio-palette.js';
import { EIFEL_PALETTE } from './eifel-palette.js';

export const TRACKS = {
  domain: { name: 'Auckland Domain', short: 'Auckland', about: 'Auckland Domain · 6.1 km · up past the museum and over Grafton Bridge', data: 'data/domain.json', fog: [260, 1700], rev: 2 },
  rouen2: { name: 'Rouen', short: 'Rouen', about: 'Rouen streets · 4.5 km · two roundabouts, two bridges over the Seine and the climb up Rue Jeanne d’Arc', data: 'data/rouen2.json', fog: [260, 1700], rev: 1 },
  paris: { name: 'Paris', short: 'Paris', about: 'Paris streets · 7.2 km · round the Arc, over to the Eiffel Tower and back past the Obelisk', data: 'data/paris.json', fog: [260, 1700], rev: 2 }, // rev 2: no floating or doubled building footprints
  lisbon: { name: 'Lisbon', short: 'Lisbon', about: 'Lisbon streets · 8.2 km · flat out along the Tagus, up through the old town and down the Avenida', data: 'data/lisbon.json', fog: [260, 1700], rev: 1 },
  tokyo: { name: 'Tokyo', short: 'Tokyo', about: 'Tokyo by night · 4.9 km · Shiba back streets, Hibiya and the palace moat, one fast run on Daiichi Keihin', data: 'data/tokyo.json', fog: [240, 1500], rev: 2, palette: TOKYO_PALETTE }, // rev 2: new back-streets lap
  wellington: { name: 'Wellington', short: 'Wellington', about: 'Wellington streets · 7.6 km · along Oriental Bay and over Mount Victoria', data: 'data/wellington.json', fog: [260, 1700], rev: 1 },
  london: { name: 'London', short: 'London', about: 'London · 3.5 km · through the lanes of the City: Bank, Leadenhall, Aldgate, Tower Hill and back', data: 'data/london.json', fog: [260, 1700], rev: 2 },
  nice: { name: 'Nice', short: 'Nice', about: 'Nice · 5.1 km · the Promenade des Anglais, round the castle hill to Port Lympia, back through Place Garibaldi to Masséna', data: 'data/nice.json', fog: [260, 1700], rev: 1, palette: NICE_PALETTE },
  newyork: { name: 'New York', short: 'New York', about: 'New York · 5.0 km · Port Imperial, across the Hudson from Manhattan: up the cliff on Pershing Road, along the top and back down to the river', data: 'data/newyork.json', fog: [260, 1700], rev: 2, palette: NEWYORK_PALETTE }, // rev 2: Port Imperial, in place of the two-bridges lap
  rio: { name: 'Rio de Janeiro', short: 'Rio', about: 'Rio · 4.0 km · down through Santa Teresa, along Botafogo beach and back up through Polidoro', data: 'data/rio.json', fog: [260, 1700], rev: 3, palette: RIO_PALETTE }, // rev 3: new lap through Santa Teresa to the Botafogo beach
  eifel: { name: 'Eifel', short: 'Eifel', about: 'Eifel · 20.8 km · the Nürburgring Nordschleife through the forest, from OpenStreetMap, with the banked Karussell', data: 'data/eifel.json', fog: [360, 2200], rev: 2, palette: EIFEL_PALETTE },
  ring: { name: 'DORD Ring', short: 'DORD Ring', about: 'DORD Ring · 4.6 km · our own circuit in the hills: a bridge over itself, a plunge and a banked bowl', data: 'data/ring.json', fog: [320, 2000], rev: 1 },
  oval: { name: 'Oval 01', short: 'Oval 01', about: 'Oval 01 · 4 km tri-oval · 31° banking · stay above the yellow line', fog: [280, 1900], rev: 1 },
  oval2: { name: 'Oval 02', short: 'Oval 02', about: 'Oval 02 · 0.9 km paperclip · two short straights, two tight turns, brake for both', fog: [280, 1900], rev: 1 },
  oval3: { name: 'Oval 03', short: 'Oval 03', about: 'Oval 03 · 4 km triangle · three turns, no two alike', fog: [280, 1900], rev: 1 },
  // the kart tracks, built from OpenStreetMap outlines (tools/build-kart.mjs), in one group at the
  // end; only karts race on them (fits), and the day's challenge draws on the tracks above (raceMenu)
  sotteville: { name: 'Circuit de l\'Europe', short: 'Sotteville', about: 'Sotteville-sous-le-Val · 1.1 km · Circuit de l\'Europe, the kart track, from OpenStreetMap', data: 'data/sotteville.json', fog: [200, 1200], rev: 2, kart: true }, // rev 2: the outline is depinched where it ran into itself
  lonato: { name: 'South Garda Karting', short: 'Lonato', about: 'Lonato del Garda, Italy · 1.0 km · the South Garda kart track, from OpenStreetMap', data: 'data/lonato.json', fog: [170, 1000], rev: 1, kart: true },
  lemans: { name: 'Circuit Alain Prost', short: 'Le Mans', about: 'Le Mans, France · 1.1 km · Circuit Alain Prost, the kart track, from OpenStreetMap', data: 'data/lemans.json', fog: [180, 1050], rev: 1, kart: true },
  mariembourg: { name: 'Karting des Fagnes', short: 'Mariembourg', about: 'Mariembourg, Belgium · 1.3 km · Karting des Fagnes, from OpenStreetMap', data: 'data/mariembourg.json', fog: [190, 1150], rev: 1, kart: true },
  hamptondowns: { name: 'Hampton Downs Go Karts', short: 'Hampton Downs', about: 'Te Kauwhata, Waikato, New Zealand · 0.7 km · Hampton Downs go-kart loop, from OpenStreetMap', data: 'data/hamptondowns.json', fog: [150, 900], rev: 1, kart: true },
  trackhouse: { name: 'Trackhouse Motorplex', short: 'Trackhouse', about: 'Mooresville, North Carolina, USA · 1.0 km · the Trackhouse kart track, from OpenStreetMap', data: 'data/trackhouse.json', fog: [170, 1000], rev: 1, kart: true },
  orlando: { name: 'Orlando Kart Center', short: 'Orlando', about: 'Orlando, Florida, USA · 1.1 km · the Orlando kart track, from OpenStreetMap', data: 'data/orlando.json', fog: [180, 1050], rev: 1, kart: true },
  newcastle: { name: 'New Castle Motorsports Park', short: 'New Castle', about: 'New Castle, Indiana, USA · 1.6 km · the New Castle kart circuit, from OpenStreetMap', data: 'data/newcastle.json', fog: [210, 1250], rev: 1, kart: true },
  auckland: { name: 'Auckland', short: 'Auckland', about: 'Auckland streets · 6.0 km · over the flyover, up to Karangahape Road and back', data: 'data/auckland.json', fog: [240, 1600], rev: 2, parked: true },
  rouen: { name: 'Rouen', short: 'Rouen', about: 'Rouen streets · 4.3 km · two bridges over the Seine and the tunnel by the cathedral', data: 'data/rouen.json', fog: [260, 1700], parked: true },
  sanfrancisco: { name: 'San Francisco', short: 'San Francisco', about: 'San Francisco · 8.3 km · over the Golden Gate both ways, round the Marin headlands and through the Presidio', data: 'data/sanfrancisco.json', fog: [500, 3200], rev: 5, parked: true }, // rev 5: the Golden Gate lap
};
export const HOME = 'domain';
export const onMenu = () => Object.keys(TRACKS).filter((id) => !TRACKS[id].parked);
/** Whether the menu offers this car on this track: karts on the kart tracks, and nothing else there. */
export const fits = (track, cls) => Boolean(TRACKS[track].kart) === Boolean(CARS[cls].kart);
/** The tracks on the menu for a car. */
export const tracksFor = (cls) => onMenu().filter((id) => fits(id, cls));
/** The menu's car tracks, which the day's challenge draws on. */
export const raceMenu = () => onMenu().filter((id) => !TRACKS[id].kart);
export const kartMenu = () => onMenu().filter((id) => TRACKS[id].kart);
