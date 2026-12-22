/**
 * src/lib/blog.ts
 * The blog at /blog/{slug}: one Markdown file per article in data/blog/.
 *
 * The front matter holds what the calendar can't (title, where to sleep, the
 * cheapest ticket, sources). Each stop names an event page; its dates, venue
 * and place on the route map come from calendar.json and tracks.json, so a
 * moved race moves in the article too. How to write one:
 * docs/queues/road-trips.md; validated by scripts/check-blog.mjs.
 * Imported in Astro frontmatter only (build-time).
 */
import type { MarkdownInstance } from 'astro';
import tracksData from '../../data/tracks.json';
import { ALL_EVENTS, eventRange, type CalendarEvent } from './events';
import type { BlogMeta, BlogStop } from './blogFiles';

export type PostStop = BlogStop & {
  ev: CalendarEvent;
  range: string;
  lat: number;
  lng: number;
};

export type Post = Omit<BlogMeta, 'stops'> & {
  slug: string;
  path: string;
  stops: PostStop[];
  /** "MAY 21 – JUN 06 2027" */
  span: string;
  /** The last race is over. */
  past: boolean;
  /** The ## headings, for the chapter list. */
  chapters: { id: string; text: string }[];
  Content: MarkdownInstance<BlogMeta>['Content'];
};

const files = import.meta.glob<MarkdownInstance<BlogMeta>>('../../data/blog/*.md', { eager: true });
const tracks = tracksData as unknown as { slug: string; lat: number; lng: number }[];

function stopOf(slug: string, stop: BlogStop): PostStop {
  const ev = ALL_EVENTS.find(e => e.path === `/events/${stop.event}`);
  const track = tracks.find(t => t.slug === ev?.trackSlug);
  if (!ev || !track) throw new Error(`blog ${slug}: no event page with a track for "${stop.event}"`);
  return { ...stop, ev, range: eventRange(ev), lat: track.lat, lng: track.lng };
}

export const POSTS: Post[] = Object.entries(files).map(([file, md]) => {
  const slug = file.split('/').pop()!.replace(/\.md$/, '');
  const fm = md.frontmatter;
  const stops = fm.stops.map(s => stopOf(slug, s));
  const first = stops[0], last = stops[stops.length - 1];
  return {
    ...fm,
    slug,
    path: `/blog/${slug}`,
    stops,
    span: `${first.range.split(/\s[-–]\s|-/)[0].trim()} – ${last.range.slice(0, 3)} ${last.range.match(/(\d+)\D*$/)![1]} ${last.ev.year}`,
    past: Date.parse(last.ev.end ?? last.ev.date) + 864e5 < Date.now(),
    chapters: md.getHeadings().filter(h => h.depth === 2).map(h => ({ id: h.slug, text: h.text })),
    Content: md.Content,
  };
}).sort((a, b) => b.published.localeCompare(a.published));

export const postsForEvent = (path: string): Post[] =>
  POSTS.filter(p => p.stops.some(s => s.ev.path === path));

/** What PostCard.astro shows for a post. */
export const postCard = (p: Post, base = '') => ({
  href: `${base}${p.path}`,
  image: `${base}/assets/blog/${p.image}.webp`,
  imageWidth: 1200,
  credit: p.imageCredit,
  meta: `Road trip · ${p.span}${p.past ? ' · Finished' : ''}`,
  title: p.title,
  text: p.subtitle,
  tags: p.stops.map(s => ({ series: s.ev.series, label: s.ev.tag })),
});
