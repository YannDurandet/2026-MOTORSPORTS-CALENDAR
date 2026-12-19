// Rally special stages, traced on OpenStreetMap roads from the organisers'
// stage maps: data/rallies/{year}-{event slug}.json. Read by the event page
// (RallyStages.astro) and the series world map (WorldMap.astro).
import { projectRaw, type MapStages } from './worldMap';

export interface RallyStage {
  ss: number[];
  day: string;
  name: string;
  km: number;
  /** The stage on the road, [lat, lng] from start to finish. */
  line?: [number, number][];
  /** A stage too short to draw at this scale (a super special): one spot. */
  point?: [number, number];
}
export interface Rally {
  event: string;
  service?: { name: string; lat: number; lng: number };
  places?: [string, number, number][];
  stages: RallyStage[];
}

const files = import.meta.glob('../../data/rallies/*.json', { eager: true, import: 'default' }) as Record<string, Rally>;
const byEvent = new Map(Object.values(files).map((r) => [r.event, r]));

/** The stages of one event, by its page path parts ("2026", "wrc-rallye-monte-carlo"). */
export function rallyFor(year: number | string, slug: string): Rally | undefined {
  return byEvent.get(`${year}/${slug}`);
}

const DAYS = ['WED', 'THU', 'FRI', 'SAT', 'SUN'];
/** The rally's days in order: a stage's colour is its day's place in this list (1-based). */
export function rallyDays(r: Rally): string[] {
  return [...new Set(r.stages.map((s) => s.day))].sort((a, b) => DAYS.indexOf(a) - DAYS.indexOf(b));
}
export const ssLabel = (s: RallyStage) => `SS${s.ss.join('/')}`;

/** The stages in the world map's units, for WorldMap.astro. */
export type RallyLayer = MapStages;
export function rallyLayer(r: Rally): RallyLayer {
  const days = rallyDays(r);
  const xs: number[] = [], ys: number[] = [];
  const P = ([lat, lng]: [number, number]) => {
    const [x, y] = projectRaw(lng, lat);
    xs.push(x); ys.push(y);
    return [+x.toFixed(4), +y.toFixed(4)] as [number, number];
  };
  const stages = r.stages.map((s) => {
    const pts = s.line ? s.line.map(P) : [P(s.point!)];
    return {
      label: ssLabel(s),
      title: `${ssLabel(s)} ${s.name}, ${s.km.toFixed(2)} km`,
      day: days.indexOf(s.day) + 1,
      d: s.line ? 'M' + pts.map((p) => p.join(' ')).join('L') : undefined,
      at: pts[0],
    };
  });
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((n) => +n.toFixed(4)) as RallyLayer['box'];
  return { box, stages };
}
