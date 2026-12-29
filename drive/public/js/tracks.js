// The tracks, in the order the menu shows them. To add one: an entry here and its data file in
// public/data/, then `node drive/tools/outlines.mjs` for the shape on its menu card.
//
// `name` is the circuit's, `short` the card's. `rev` goes up when a layout changes, so that times
// set on the old one don't count. `fog` is where it starts and ends, in metres. A `parked` track
// is off the menu but still opens at ?track=… `palette` lays colours over theme.js's, by theme.
import { TOKYO_PALETTE } from './tokyo-palette.js';

export const TRACKS = {
  domain: { name: 'Auckland Domain', short: 'Auckland', about: 'Auckland Domain · 6.1 km · up past the museum and over Grafton Bridge', data: 'data/domain.json', fog: [260, 1700], rev: 2 },
  rouen2: { name: 'Rouen', short: 'Rouen', about: 'Rouen streets · 4.5 km · two roundabouts, two bridges over the Seine and the climb up Rue Jeanne d’Arc', data: 'data/rouen2.json', fog: [260, 1700], rev: 1 },
  paris: { name: 'Paris', short: 'Paris', about: 'Paris streets · 7.2 km · round the Arc, over to the Eiffel Tower and back past the Obelisk', data: 'data/paris.json', fog: [260, 1700], rev: 1 },
  lisbon: { name: 'Lisbon', short: 'Lisbon', about: 'Lisbon streets · 8.2 km · flat out along the Tagus, up through the old town and down the Avenida', data: 'data/lisbon.json', fog: [260, 1700], rev: 1 },
  sanfrancisco: { name: 'San Francisco', short: 'San Francisco', about: 'San Francisco · the waterfront, up Russian Hill, down Lombard and back over Nob Hill', data: 'data/sanfrancisco.json', fog: [260, 1700], rev: 2 },
  tokyo: { name: 'Tokyo', short: 'Tokyo', about: 'Tokyo by night · 7.3 km · Ginza’s neon, the temple gates, under Tokyo Tower and back past the palace moat', data: 'data/tokyo.json', fog: [240, 1500], rev: 1, palette: TOKYO_PALETTE },
  wellington: { name: 'Wellington', short: 'Wellington', about: 'Wellington streets · 7.6 km · along Oriental Bay and over Mount Victoria', data: 'data/wellington.json', fog: [260, 1700], rev: 1 },
  london: { name: 'London', short: 'London', about: 'London · 5.2 km · the Mall, round Parliament Square, both river bridges and back through Admiralty Arch', data: 'data/london.json', fog: [260, 1700], rev: 1 },
  ring: { name: 'DORD Ring', short: 'DORD Ring', about: 'DORD Ring · 4.6 km · our own circuit in the hills: a bridge over itself, a plunge and a banked bowl', data: 'data/ring.json', fog: [320, 2000], rev: 1 },
  oval: { name: 'Oval 01', short: 'Oval', about: 'Oval 01 · 4 km tri-oval · 31° banking · stay above the yellow line', fog: [280, 1900], rev: 1 },
  sotteville: { name: 'Circuit de l\'Europe', short: 'Sotteville', about: 'Sotteville-sous-le-Val · 1.1 km · Circuit de l\'Europe, the kart track, from OpenStreetMap', data: 'data/sotteville.json', fog: [200, 1200], rev: 1 },
  auckland: { name: 'Auckland', short: 'Auckland', about: 'Auckland streets · 6.0 km · over the flyover, up to Karangahape Road and back', data: 'data/auckland.json', fog: [240, 1600], rev: 2, parked: true },
  rouen: { name: 'Rouen', short: 'Rouen', about: 'Rouen streets · 4.3 km · two bridges over the Seine and the tunnel by the cathedral', data: 'data/rouen.json', fog: [260, 1700], parked: true },
};
export const HOME = 'domain';
export const onMenu = () => Object.keys(TRACKS).filter((id) => !TRACKS[id].parked);
