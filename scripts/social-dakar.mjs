/**
 * social-dakar.mjs: the Dakar Rally posts. Used by social.mjs, which hands it the
 * drawing tools; how-to in docs/social-posts.md, the automatic run in docs/queues/dakar.md.
 *
 *   npm run social -- --dakar                    the opening reel: what the Dakar is, and its route
 *   npm run social -- --dakar=stage-6.json       the overall standings after a stage
 *
 * The route, dates and words of the opening reel are in data/dakar.json.
 *
 * A standings file holds what each source says, copied separately:
 *   { "stage": 6, "incident": false, "sources": [
 *     { "name": "…", "url": "https://…", "cars": [ROW, ROW, ROW], "bikes": [ROW, ROW, ROW] }, …two or more ] }
 *   ROW = { "name": "Nasser Al-Attiyah", "country": "QA", "team": "Ford", "gap": "+9:42" }   (no gap for the leader)
 * Nothing is made unless two different websites agree on every name, place and gap.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const CLASSES = [['cars', 'CARS', '#ffb454'], ['bikes', 'BIKES', '#6fb7ff']];
const bare = (s) => s.normalize('NFD').replace(/[^A-Za-z]/g, '').toLowerCase();
const site = (url) => new URL(url).hostname.split('.').slice(-2).join('.');

/** "+1:02:03" or "+9:42" or "+0:02" as seconds. */
export function seconds(gap) {
  if (!/^\+(\d+:[0-5]\d:[0-5]\d|[0-5]?\d:[0-5]\d)$/.test(gap ?? '')) throw new Error(`"${gap}" is not a gap: write +9:42 or +1:02:03`);
  return gap.slice(1).split(':').reduce((total, part) => total * 60 + Number(part), 0);
}

/** Every reason not to post these standings. An empty list means they are good. */
export function problems(data, stages) {
  const list = [], { stage, sources = [] } = data;
  if (!Number.isInteger(stage) || stage < 1 || stage > stages) list.push(`stage must be 1 to ${stages}`);
  if (data.incident !== false) list.push('"incident" must be false: after a serious accident nothing is posted');
  try {
    if (new Set(sources.map((s) => site(s.url))).size < 2) list.push('two different websites are needed');
    for (const s of sources) for (const [key] of CLASSES) {
      const rows = s[key] ?? [];
      if (rows.length !== 3) { list.push(`${s.name}: ${key} needs its top three`); continue; }
      if (rows.some((r) => !r.name || !r.country || !r.team)) list.push(`${s.name}: a name, country or team is missing in ${key}`);
      const [second, third] = rows.slice(1).map((r) => seconds(r.gap));
      if (second > third) list.push(`${s.name}: the gaps in ${key} are out of order`);
      rows.forEach((r, i) => {
        const first = sources[0][key]?.[i];
        if (!first || bare(first.name) !== bare(r.name) || (i && seconds(first.gap) !== seconds(r.gap)))
          list.push(`${key}, place ${i + 1}: ${sources[0].name} has ${first?.name} ${first?.gap ?? ''}, ${s.name} has ${r.name} ${r.gap ?? ''}`);
      });
    }
  } catch (e) { list.push(e.message); }
  return list;
}

/** A gap as the voice says it: "2 seconds", "more than 9 minutes", "more than an hour". */
function sayGap(gap) {
  const s = seconds(gap), m = Math.floor(s / 60), h = Math.floor(s / 3600), many = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  if (h) return `more than ${h === 1 ? 'an hour' : `${h} hours`}`;
  if (m >= 2) return s % 60 ? `more than ${m} minutes` : `${m} minutes`;
  return m ? `${many(1, 'minute')}${s % 60 ? ` and ${many(s % 60, 'second')}` : ''}` : many(s, 'second');
}

export async function dakar(file, { config, ROOT, box, col, mono, flag, COLOR, W, post, reel, script, headOf, lit, caption, fitX, link, routePicture, routeMap, photoPixels }) {
  const { stops, stages, year, event, launch } = config;
  const credits = config.photos.map((p) => `📷 ${p.credit}, edited: ${p.page}`).join('\n');
  const MAP_BOX = { x: 0.56, y: 0.2, w: 0.36, h: 0.66 }, top = 570;
  const spacer = box({ width: 440 });   // keeps the title off the map
  const line = (accent, ...children) => box({ alignItems: 'center', height: 100, padding: '0 20px', gap: 18, backgroundColor: COLOR.row, border: `2px solid ${COLOR.line}`, borderLeft: `8px solid ${accent}`, borderRadius: 16 }, ...children);
  const two = (small, big, size = 34) => col({ flex: 1, gap: 6 }, box({ fontSize: 22, color: COLOR.dim }, small), box({ fontWeight: 700, fontSize: size, color: COLOR.white }, big));
  const chip = (text) => mono(26, COLOR.white, text, { padding: '10px 16px', borderRadius: 10, backgroundColor: COLOR.chip });
  const pictures = await Promise.all(config.photos.map(photoPixels));

  if (!file) {
    const rows = stops.map((s, i) => line(CLASSES[0][2], mono(34, CLASSES[0][2], String(i + 1), { width: 34 }), two(s.what, s.name), chip(s.dates)));
    await post('dakar-launch.png', { picture: await routePicture(stops, W, top, MAP_BOX), top, kicker: `9–23 JAN ${year}`, title: launch.title, sub: 'For the first time since 2007', side: spacer, rows, footer: 'Lowest total time wins' });
    const card = (s, i) => col({ flex: 1, justifyContent: 'center', gap: 18, padding: '0 34px', backgroundColor: COLOR.row, border: `3px solid ${COLOR.nextDay}`, borderRadius: 24 },
      box({ justifyContent: 'flex-end' }, mono(32, COLOR.white, s.dates, { padding: '10px 18px', borderRadius: 12, backgroundColor: COLOR.chip })),
      box({ fontFamily: 'Title', fontWeight: 900, fontSize: 64, color: COLOR.white, textTransform: 'uppercase' }, `${i + 1}. ${s.name}`),
      box({ fontSize: 32, color: COLOR.soft }, s.what));
    const video = await reel('dakar-launch-reel.mp4', {
      pictures, cover: { kicker: `DAKAR RALLY · 9–23 JAN ${year}`, title: launch.title }, flyby: launch.flyby,
      route: { map: await routeMap(stops, 2376, 4224, { x: 0.16, y: 0.2, w: 0.64, h: 0.36 }), cards: stops.map(card) }, lines: script('dakar', launch.lines),
    });
    const days = stops.map((s) => `${s.dates}: ${s.name}`);
    caption('DAKAR: THE OPENING', 'the day before the start', `${video ? 'dakar-launch-reel.mp4 on Instagram, ' : ''}dakar-launch.png on X`,
      `The Dakar is back in Africa for the first time since 2007 🏜️\n\nNew to it? It's simple. Every day is a stage: a timed run across open desert, against the clock. The times are added up, and after two weeks the lowest total wins. Bikes, cars and trucks each have their own winner.\n\nThis year's route:\n${days.join('\n')}\n\nWe'll post the standings along the way. The whole ${year} season: link in bio.\n\n#Dakar${year} #DakarRally #motorsport\n\n${credits}`,
      fitX('The Dakar is back in Africa for the first time since 2007 🏜️\n\nTwo weeks of desert, and the lowest total time wins.', [], `Dates and details: ${link(`events/${event}`)}`),
      `Map of the ${year} Dakar route. ${stops.map((s) => `${s.name}, ${s.dates}: ${s.what}`).join('. ')}.`);
    return;
  }

  const path = [file, resolve(ROOT, file), resolve(ROOT, 'social/dakar', file)].find(existsSync);
  if (!path) throw new Error(`No file "${file}"`);
  const data = JSON.parse(readFileSync(path, 'utf8')), bad = problems(data, stages);
  if (bad.length) throw new Error(`Not posting:\n${bad.map((b) => `  – ${b}`).join('\n')}`);
  const { stage, sources: [facts] } = data, over = stage === stages, left = stages - stage, togo = `${left} stage${left === 1 ? '' : 's'} to go`;
  const at = stops.findLastIndex((s) => s.until <= stage), here = Math.max(0, at);
  const half = stage === stops.find((s) => /rest day/.test(s.what))?.until;
  const list = CLASSES.flatMap(([key, label, color]) => facts[key].map((r, i) => ({ ...r, place: i + 1, label, color })));
  const row = (r) => line(r.color, mono(40, r.color, String(r.place), { width: 34 }), flag(r.country, 36), two(`${r.label} · ${r.team}`, r.name, r.name.length > 22 ? 28 : 34), chip(r.place === 1 ? (over ? 'WINNER' : 'LEADER') : r.gap));
  const title = over ? `Dakar ${year} winners` : `Dakar after stage ${stage}`;
  const name = `dakar-stage-${stage}`;
  await post(`${name}.png`, {
    picture: await routePicture(stops, W, top, MAP_BOX, here), top, kicker: over ? 'FINAL STANDINGS' : half ? 'HALFWAY' : `STAGE ${stage} OF ${stages}`, title,
    sub: over ? 'Two weeks, one total time' : togo[0].toUpperCase() + togo.slice(1), side: spacer, rows: list.map(row), footer: 'Lowest total time wins',
  });
  const lead = (key) => `${key === 'cars' ? 'In the cars,' : 'On the bikes,'} ${facts[key][0].name} ${over ? 'wins' : 'leads'} by ${sayGap(facts[key][1].gap)}.`;
  const lines = script(name, {
    hook: over ? 'Who won the Dakar?' : half ? 'Halfway through the Dakar. Who is winning?' : `Who is winning the Dakar after stage ${stage}?`,
    story: over ? 'Two weeks of desert, and the lowest total time wins.' : `Every day's time is added up. The lowest total leads, with ${togo}.`,
    list: `${lead('cars')} ${lead('bikes')}`, end: 'The whole season, in your time zone, at dord dot racing.',
  });
  const video = await reel(`${name}-reel.mp4`, {
    pictures, head: headOf(over ? 'FINAL STANDINGS' : togo.toUpperCase(), title),
    rows: list.map((r) => ({ plain: row(r), lit: lit(row(r)), name: r.place === 1 ? r.name : '-' })), rowHeight: 124, zoom: 1.1, lines,
  });
  const table = CLASSES.map(([key, label]) => `${label}\n${facts[key].map((r, i) => `${i + 1}. ${r.name}${i ? ` ${r.gap}` : ''}`).join('\n')}`);
  const short = CLASSES.map(([key, label]) => `${label[0]}${label.slice(1).toLowerCase()}: ${facts[key][0].name}, by ${facts[key][1].gap.slice(1)}`);
  const headline = over ? `The ${year} Dakar is won 🏁` : `${half ? 'Halfway through the Dakar' : `Dakar, stage ${stage} of ${stages}`} 🏜️`;
  const note = over ? '' : 'Late penalties can still change these times.';
  caption(`DAKAR: ${over ? 'THE FINISH' : `AFTER STAGE ${stage}`}`, 'the same evening', `${video ? `${name}-reel.mp4 on Instagram, ` : ''}${name}.png on X`,
    `${headline}\n\n${lead('cars')} ${lead('bikes')}\n\n${table.join('\n\n')}\n\nHow it works: every day's time is added up, and the lowest total ${over ? 'wins' : `leads. ${togo[0].toUpperCase()}${togo.slice(1)}`}.${note ? ` ${note}` : ''}\n\nThe whole ${year} season: link in bio.\n\n#Dakar${year} #DakarRally #motorsport\n\n${credits}`,
    fitX(headline, short, `${over ? 'Two weeks of desert' : togo[0].toUpperCase() + togo.slice(1)}. The season: ${link(`events/${event}`)}`),
    `${title}. ${table.join('. ').replace(/\n/g, ', ')}.`);
}
