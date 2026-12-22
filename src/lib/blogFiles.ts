/**
 * The front matter of data/blog/*.md read from disk, for code that runs in Node
 * outside Vite (the share images, src/integrations/og.ts). Pages use
 * src/lib/blog.ts, which also renders the Markdown.
 */
import { readdirSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { parse } from 'yaml';

/** Side of the pin or town its name goes on the route map. */
export type LabelSide = 'above' | 'below' | 'left' | 'right';

/** A point the route passes through, [lat, lng]; with `town`, a named dot. */
export type RoutePoint = { at: [number, number]; town?: string; label?: LabelSide };

export type BlogStop = {
  /** Event page without /events/, e.g. "2027/f1-monaco-gp". */
  event: string;
  /** Short name on the route map ("Mugello"). */
  name: string;
  /** Default "below". */
  label?: LabelSide;
  /** The way here from the previous stop, so the line follows the land. */
  via?: RoutePoint[];
  /** Town to sleep in, and why. */
  stay: string;
  stayNote?: string;
  /** Cheapest way in, as published by the seller. */
  ticket: string;
  ticketUrl: string;
};

export type BlogMeta = {
  title: string;
  subtitle: string;
  description: string;
  /** YYYY-MM-DD */
  published: string;
  /** Preview picture: public/assets/blog/{image}.webp (1200 wide) and {image}-640w.webp. */
  image: string;
  imageCredit: string;
  updated?: string;
  stops: BlogStop[];
  sources: string[];
};

const DIR = 'data/blog';

export function readBlogMeta(): (BlogMeta & { slug: string })[] {
  return readdirSync(resolve(process.cwd(), DIR)).filter(f => f.endsWith('.md')).map(f => {
    const fm = readFileSync(resolve(process.cwd(), DIR, f), 'utf8').match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
    return { ...(parse(fm) as BlogMeta), slug: f.replace(/\.md$/, '') };
  });
}
