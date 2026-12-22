/**
 * social-news.mjs: a post about one piece of news. Used by social.mjs, which
 * hands it the drawing tools; how-to in docs/social-posts.md, the daily check in
 * docs/queues/news.md.
 *
 *   npm run social -- --news=verstappen.json
 *
 * The file:
 *   { "headline": "Max Verstappen is doing a 24 hour race",       // 60 characters at most
 *     "story": "What it means, in one sentence.",
 *     "event": "2027/imsa-rolex-24-at-daytona",                   // the race to watch; leave out if there is none
 *     "sources": ["https://…"] }                                  // where the news is confirmed
 *
 * The race's date and start time come from the calendar, never from the file.
 * While they are TBC the post shows the date only.
 */

/** Every reason not to make this post. An empty list means it is good. */
export function problems(data, event) {
  const list = [];
  for (const key of ['headline', 'story']) if (!data[key]?.trim()) list.push(`"${key}" is missing`);
  if (data.headline?.length > 60) list.push(`the headline is ${data.headline.length} characters: 60 at most`);
  if (!data.sources?.length || data.sources.some((s) => !/^https:\/\//.test(s))) list.push('"sources" needs at least one https link');
  if (data.event && !event) list.push(`no event "${data.event}" in the calendar`);
  return list;
}

/** "Sat 30 Jan" or "25–31 Jan", as the voice should say it. */
const spoken = (date) => date.replace(/–/g, ' to ').replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\b/g, (w) => LONG[w]);
const LONG = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday',
  Jan: 'January', Feb: 'February', Mar: 'March', Apr: 'April', Jun: 'June', Jul: 'July', Aug: 'August', Sep: 'September', Sept: 'September', Oct: 'October', Nov: 'November', Dec: 'December' };

export async function news(data, { ev, photo, box, COLOR, post, reel, script, headOf, lit, caption, fitX, link, tag, tags, place, map, eventRow, cities, cityRow, startRows, times, timesLine, when, hourAndMinute }) {
  const { headline, story } = data;
  const official = !!ev?.official;
  const credit = photo ? `\n\n${photo.credit}` : '';
  const page = ev ? `events/${ev.path}` : '';
  // With no race to show, the reel holds the story on a card while the voice reads it.
  const card = box({ flex: 1, alignItems: 'center', padding: '0 40px', backgroundColor: COLOR.row, border: `3px solid ${COLOR.line}`, borderRadius: 24, fontSize: 46, lineHeight: 1.35, color: COLOR.white }, story);

  await post('news.png', {
    artEvent: ev, photo, kicker: 'NEWS', title: headline, sub: story,
    ...(ev && { badge: tag(ev, 26) }),
    ...(official && { side: map(ev, 300) }),
    rows: !ev ? [] : official ? cities.map(cityRow(ev)) : [eventRow(ev)],
    footer: official ? `${ev.title}, ${place(ev)}` : 'Every race, in your time zone',
    ...(!ev && { top: 1200 }),
  });

  const video = await reel('news-reel.mp4', {
    artEvent: ev, photo,
    head: headOf(official ? 'YOUR START TIME' : 'NEWS', ev ? ev.title : headline),
    ...(official && { clock: hourAndMinute(ev), drawing: map(ev, 520), rows: startRows(ev), rowHeight: 112 }),
    ...(ev && !official && { rows: [{ plain: eventRow(ev), lit: lit(eventRow(ev)), name: ev.title }], rowHeight: 190, zoom: 1.2 }),
    ...(!ev && { rows: [{ plain: card, lit: card, name: '' }], rowHeight: 420 }),
    lines: script('news', {
      hook: headline,
      ...(ev && { story }),
      list: official ? timesLine(ev) : ev ? `${ev.title}. ${spoken(when(ev))}.` : story,
      end: official ? 'Your start time, at dord dot racing.' : 'Every race, at dord dot racing.',
    }),
  });

  const lines = official ? times(ev) : ev ? [`${ev.title}: ${when(ev)}`] : [];
  const hashtags = ev ? tags([ev]) : '#motorsport';
  caption('NEWS', 'as soon as Yann approves it', `${video ? 'news-reel.mp4 on Instagram, ' : ''}news.png on X`,
    `${headline}\n\n${story}${lines.length ? `\n\n${lines.join('\n')}` : ''}\n\n${official ? 'Your start time' : 'Every race, in your time zone'}: link in bio.\n\n${hashtags}${credit}`,
    fitX(headline, [story], `${official ? 'Your start time' : 'More'}: ${link(page)}${credit}`),
    `${headline}. ${story}${lines.length ? ` ${lines.join('. ')}.` : ''}`);
}
