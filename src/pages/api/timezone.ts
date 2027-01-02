// ============================================================================
// /api/timezone — a subscriber picks the time zone for the Thursday email
//
// URL format: /api/timezone?email=user@example.com&token=<hmac>
// The link is in every schedule email; the token is
// base64url(HMAC-SHA256("tz:" + email, UNSUB_SECRET)), see src/lib/unsub-token.ts.
//
// GET  → page with a list of time zones. GET changes nothing.
// POST → saves the choice.
//
// Standalone HTML shell shared with /api/unsubscribe: src/lib/standalonePage.ts.
// ============================================================================

export const prerender = false;

import { env } from 'cloudflare:workers';
import { createClient } from '@libsql/client/web';
import type { APIRoute } from 'astro';
import { verifyZoneToken } from '../../lib/unsub-token';
import { saveZone, loadZones, isTimeZone } from '../../lib/subscriberZones';
import { escapeHtml } from '../../lib/html';
import { standalonePage as page } from '../../lib/standalonePage';

const invalid = () => page('Link not valid',
  `<h1>This link is not valid</h1><p>Use the link in your newest schedule email.</p>`, 400);
const unavailable = () => page('Not available', '<h1>Something went wrong</h1><p>Please try again later.</p>', 500);

async function readParams(url: URL) {
  const email = (url.searchParams.get('email') ?? '').trim().toLowerCase();
  const token = url.searchParams.get('token') ?? '';
  const secret = ((env as any).UNSUB_SECRET ?? import.meta.env.UNSUB_SECRET ?? '') as string;
  const valid = !!secret && !!email && !!token && await verifyZoneToken(email, token, secret);
  const dbUrl   = (env as any).TURSO_DATABASE_URL ?? import.meta.env.TURSO_DATABASE_URL;
  const dbToken = (env as any).TURSO_AUTH_TOKEN   ?? import.meta.env.TURSO_AUTH_TOKEN;
  const db = dbUrl && dbToken ? createClient({ url: dbUrl, authToken: dbToken }) : null;
  return { email, token, valid, db };
}

export const GET: APIRoute = async ({ url }) => {
  const { email, token, valid, db } = await readParams(url);
  if (!valid) return invalid();
  if (!db) return unavailable();

  let saved: string | undefined;
  try { saved = (await loadZones(db)).get(email); }
  catch (err: any) { console.error('[timezone] DB error:', err?.message ?? err); }

  // The list uses one spelling per zone ("Asia/Calcutta", "Europe/Kiev") and a
  // browser may report the other, so the saved or browser zone is added when
  // missing: otherwise Save would quietly pick the first entry.
  const zones = ['UTC', ...Intl.supportedValuesOf('timeZone')];
  if (saved && !zones.includes(saved)) zones.unshift(saved);
  const options = zones
    .map(z => `<option value="${escapeHtml(z)}"${z === saved ? ' selected' : ''}>${escapeHtml(z.replace(/_/g, ' '))}</option>`)
    .join('');
  // Nothing saved yet: start the list on the browser's own zone.
  const preselect = saved ? '' : `<script>
    var s = document.getElementById('tz'), z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (z) {
      s.value = z;
      if (s.value !== z) { s.add(new Option(z.replace(/_/g, ' '), z), 0); s.value = z; }
    }
  </script>`;

  return page('Your time zone', `
  <h1>Your time zone</h1>
  <p>Pick your city, and the Thursday email to <span class="email">${escapeHtml(email)}</span> will show its times there.</p>
  <form method="POST" action="/api/timezone?email=${encodeURIComponent(email)}&amp;token=${encodeURIComponent(token)}">
    <p><label for="tz">Time zone</label><br><select class="select" id="tz" name="timezone">${options}</select></p>
    <button class="btn" type="submit">Save</button>
  </form>${preselect}`);
};

export const POST: APIRoute = async ({ url, request }) => {
  const { email, valid, db } = await readParams(url);
  if (!valid) return invalid();
  if (!db) return unavailable();

  const zone = (await request.formData().catch(() => null))?.get('timezone');
  if (!isTimeZone(zone)) return page('Not saved', '<h1>Not saved</h1><p>Go back and pick a time zone from the list.</p>', 400);

  try {
    const known = await db.execute({ sql: 'SELECT 1 FROM subscribers WHERE email = ?', args: [email] });
    if (!known.rows.length) return invalid();
    await saveZone(db, email, zone);
  } catch (err: any) {
    console.error('[timezone] DB error:', err?.message ?? err);
    return unavailable();
  }
  return page('Time zone saved', `
  <h1>Saved.</h1>
  <p>Your schedule emails will use <span class="email">${escapeHtml(zone.replace(/_/g, ' '))}</span> time.</p>`);
};
