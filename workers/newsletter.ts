// =============================================================================
// workers/newsletter.ts — "From The Pit Wall", two emails a week
//
//   Tuesday  08:00 UTC  last weekend's results (with the weekly article's summaries)
//   Thursday 08:00 UTC  this weekend's schedule
//
// Run by Cloudflare cron. What goes in each email: newsletterIssues.ts.
// Manual run: POST ?issue=results|schedule with the X-Cron-Secret header.
// Add &test=you@example.com to send that issue to one address only.
//
// Required secrets (set via `wrangler secret put` or CF dashboard):
//   RESEND_API_KEY, RESEND_FROM_EMAIL, TURSO_DATABASE_URL, TURSO_AUTH_TOKEN, CRON_SECRET,
//   UNSUB_SECRET (without it, unsubscribe links fall back to a mailto: link)
// =============================================================================

import { createClient } from '@libsql/client';
import { Resend } from 'resend';
import { sendInBatches, type Outgoing } from './sendBatches';
// The same token code the site's /api/unsubscribe verifies with (wrangler bundles it).
import { computeUnsubToken, unsubUrl, computeZoneToken, zoneUrl } from '../src/lib/unsub-token';
import { loadZones, DEFAULT_ZONE } from '../src/lib/subscriberZones';
import {
  resultsIssue, scheduleIssue, withoutZoneLink, UNSUB, ZONE_LINK,
  type Issue, type Kind, type Calendar, type Track, type RecapFeed,
} from './newsletterIssues';

// =============================================================================
// ENVIRONMENT
// =============================================================================

interface Env {
  RESEND_API_KEY: string;
  RESEND_FROM_EMAIL: string;
  TURSO_DATABASE_URL: string;
  TURSO_AUTH_TOKEN: string;
  CRON_SECRET: string;
  UNSUB_SECRET: string;        // HMAC key for per-recipient unsubscribe tokens
}

// =============================================================================
// DATA — from the live site
// =============================================================================

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

/** The issue as a reader in a given time zone gets it (only the schedule differs). */
async function buildIssue(kind: Kind, now: Date): Promise<(zone: string) => Issue | null> {
  const calendar = await getJson<Calendar>('https://dord.racing/data/calendar.json');
  if (kind === 'schedule') {
    const tracks = await getJson<Track[]>('https://dord.racing/data/tracks.json');
    const built = new Map<string, Issue | null>();
    return zone => {
      if (!built.has(zone)) built.set(zone, scheduleIssue(calendar, tracks, now, zone));
      return built.get(zone)!;
    };
  }
  // Without the article the results email still goes out, winners only.
  const recap = await getJson<RecapFeed | null>('https://dord.racing/data/recap.json')
    .catch(err => { console.error(`No recap: ${err?.message ?? err}`); return null; });
  const results = resultsIssue(calendar, recap, now);
  return () => results;
}

// =============================================================================
// SEND
// =============================================================================

async function sendNewsletter(env: Env, kind: Kind, testTo?: string): Promise<void> {
  const issueFor = await buildIssue(kind, new Date());
  // What is in it, its key and its subject don't depend on the zone.
  const issue = issueFor(DEFAULT_ZONE);
  if (!issue) {
    console.log(`Nothing for the ${kind} email — skipping send.`);
    return;
  }

  const db = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });
  let zones = new Map<string, string>();
  if (kind === 'schedule') {
    try { zones = await loadZones(db); }
    catch (err: any) { console.error(`Time zones unavailable (${err?.message ?? err}): sending Paris time`); }
  }

  const resend    = new Resend(env.RESEND_API_KEY);
  const fromEmail = env.RESEND_FROM_EMAIL || 'DORD Racing <weekly@dord.racing>';

  const build = async (to: string): Promise<Outgoing> => {
    // Per-recipient unsubscribe URL (HMAC token tied to email address)
    const token     = env.UNSUB_SECRET ? await computeUnsubToken(to, env.UNSUB_SECRET) : '';
    const unsubLink = token ? unsubUrl(to, token) : `mailto:weekly@dord.racing?subject=unsubscribe`;
    const zoneLink  = env.UNSUB_SECRET ? zoneUrl(to, await computeZoneToken(to, env.UNSUB_SECRET)) : '';
    let own         = issueFor(zones.get(to) ?? DEFAULT_ZONE)!;
    // No secret, no signed link: leave the "change your time zone" link out.
    if (!zoneLink) own = withoutZoneLink(own);
    return {
      from:    fromEmail,
      to,
      subject: issue.subject,
      // Personalise footer links in both HTML and plain text
      html:    own.html.replaceAll(UNSUB, unsubLink).replaceAll(ZONE_LINK, zoneLink),
      text:    own.text.replaceAll(UNSUB, unsubLink).replaceAll(ZONE_LINK, zoneLink),
      headers: token ? {
        'List-Unsubscribe':      `<mailto:weekly@dord.racing?subject=unsubscribe>, <${unsubLink}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      } : {},
    };
  };

  if (testTo) {
    const message = await build(testTo);
    const { error } = await resend.emails.send({ ...message, subject: `[TEST] ${message.subject}` });
    if (error) throw new Error(`${error.name}: ${error.message}`);
    console.log(`Test ${kind} email sent.`);
    return;
  }

  // Fetch subscriber list from Turso
  const subsResult = await db.execute("SELECT email FROM subscribers WHERE status = 'active'");
  const emails = subsResult.rows.map((r: any) => r.email as string);

  if (emails.length === 0) {
    console.log('No active subscribers.');
    return;
  }

  // Sent log: one row per (issue, address), so a second run of the same issue
  // only fills the gaps. The worker creates the table itself (also documented
  // in db/schema.sql); if it can't, it sends without the log, as before.
  let logReady = true;
  try {
    await db.execute(`CREATE TABLE IF NOT EXISTS newsletter_sends (
      week    TEXT     NOT NULL,
      email   TEXT     NOT NULL,
      sent_at DATETIME NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (week, email)
    )`);
  } catch (err: any) {
    logReady = false;
    console.error(`Sent log unavailable (${err?.message ?? err}): sending without it`);
  }

  console.log(`Sending the ${kind} email (${issue.key}) to ${emails.length} subscribers…`);

  const summary = await sendInBatches(emails, build, {
    alreadySent: async () => {
      if (!logReady) return new Set<string>();
      const r = await db.execute({ sql: 'SELECT email FROM newsletter_sends WHERE week = ?', args: [issue.key] });
      return new Set(r.rows.map((x: any) => x.email as string));
    },
    sendBatch: async (batch, idempotencyKey) => {
      try {
        const { error } = await resend.batch.send(batch, { idempotencyKey });
        if (!error) return { ok: true };
        const code = error.statusCode;
        return { ok: false, retryable: code === null || code === 429 || code >= 500, error: `${error.name}: ${error.message}` };
      } catch (err: any) {
        return { ok: false, retryable: true, error: err?.message ?? String(err) };
      }
    },
    recordSent: async (sent) => {
      if (!logReady) return;
      await db.batch(sent.map(email => ({
        sql:  'INSERT OR IGNORE INTO newsletter_sends (week, email) VALUES (?, ?)',
        args: [issue.key, email],
      })), 'write');
    },
    sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
    log:   msg => console.error(msg),
  }, { issue: issue.key });

  console.log(`Done. Sent: ${summary.sent}${summary.skipped ? ` / Already sent earlier: ${summary.skipped}` : ''}${summary.failed ? ` / Failed: ${summary.failed}` : ''}`);
  if (summary.failed) throw new Error(`${summary.failed} message(s) were not sent; run the send again to retry them`);
}

// =============================================================================
// WORKER EXPORT
// =============================================================================

export default {
  // HTTP handler — manual trigger in dev / testing
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 });
    }
    if (request.headers.get('X-Cron-Secret') !== env.CRON_SECRET) {
      return new Response('Unauthorized', { status: 401 });
    }
    const params = new URL(request.url).searchParams;
    const kind = params.get('issue');
    const test = params.get('test');
    if (kind !== 'results' && kind !== 'schedule') {
      return new Response('Add ?issue=results or ?issue=schedule', { status: 400 });
    }
    // Without `test` the issue goes to everyone, so a mistyped or empty one
    // (an unset variable) must not fall through to that.
    const unknown = [...params.keys()].some(k => k !== 'issue' && k !== 'test');
    if (unknown || (test !== null && !test.includes('@'))) {
      return new Response('Only ?issue= and &test=<address> are accepted', { status: 400 });
    }
    try {
      await sendNewsletter(env, kind, test ?? undefined);
      return new Response('Done', { status: 200 });
    } catch (err: any) {
      console.error('Newsletter send failed:', err);
      return new Response(`Error: ${err?.message ?? err}`, { status: 500 });
    }
  },

  // Cron handler — Tuesday sends the results, Thursday the schedule
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    const kind: Kind = new Date(event.scheduledTime).getUTCDay() === 2 ? 'results' : 'schedule';
    ctx.waitUntil(sendNewsletter(env, kind).catch(err => console.error('Newsletter send failed:', err?.message ?? err)));
  },
};
