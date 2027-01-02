import type { APIRoute } from 'astro';
import { RECAPS } from '../../lib/recaps';
import { jsonResponse } from '../../lib/http';

// The latest weekly results article, for the Tuesday results email
// (workers/newsletterIssues.ts). `null` before the first article.
export const GET: APIRoute = () => {
  const recap = RECAPS[0];
  if (!recap) return jsonResponse(null);
  const { season, week, span, published, headline, intro, path, items } = recap;
  return jsonResponse({
    season, week, span, published, headline, intro, path,
    items: items.map(({ series, title, podium, podiumLabel, short, event }) => ({
      series, title, podium, podiumLabel,
      slug: event.slug,
      date: event.end ?? event.date,
      results: event.results,
      summary: short,
    })),
  });
};
