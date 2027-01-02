// ============================================================================
// /api/subscribe — Newsletter signup endpoint
// ============================================================================
//
// SETUP CHECKLIST (one-time):
//   [x] Server adapter added (astro.config.mjs → @astrojs/cloudflare)
//   [x] Turso DB created and schema applied
//   [x] TURSO_DATABASE_URL added to deployment env vars (Cloudflare Workers → Settings → Variables)
//   [x] TURSO_AUTH_TOKEN added to deployment env vars
//   [x] RESEND_API_KEY added to deployment env vars
//   [x] RESEND_FROM_EMAIL added to deployment env vars
//
// SECRETS (Cloudflare Workers → the site Worker → Settings → Variables and Secrets):
//   TURSO_DATABASE_URL   libsql://your-db-name.turso.io
//   TURSO_AUTH_TOKEN     your-turso-auth-token
//   RESEND_API_KEY       re_xxxxxxxxxxxxxxxxxxxx
//   RESEND_FROM_EMAIL    DORD Racing <weekly@dord.racing>
//
// ============================================================================

export const prerender = false;

import { env } from 'cloudflare:workers';
import { createClient } from '@libsql/client/web';
import { Resend } from 'resend';
import type { APIRoute } from 'astro';
import { computeUnsubToken, unsubUrl, computeConfirmToken, confirmUrl } from '../../lib/unsub-token';
import { jsonResponse } from '../../lib/http';
import { saveZone, isTimeZone } from '../../lib/subscriberZones';
import { emailShell, button, footerLinkStyle, C, BODY } from '../../lib/emailShell';

const WELCOME_TEXT = `Welcome to From The Pit Wall.

Two emails a week: last weekend's results on Tuesday, this weekend's schedule on Thursday.

— The Department of Racing Drivers
dord.racing

Unsubscribe: {UNSUB}
(This link is personalised — do not share it.)`;

const paragraph = (text: string, colour = C.soft) =>
  `<p style="margin:0 0 16px;${BODY}font-size:15px;line-height:1.65;color:${colour};">${text}</p>`;

const welcomeHtml = (unsubLink: string) => emailShell({
  title: "You're on the grid.",
  preheader: 'Results on Tuesday, the weekend schedule on Thursday.',
  header: 'welcome',
  footerLink: `<a href="${unsubLink}" style="${footerLinkStyle}">Unsubscribe</a>`,
  rows: `<tr><td style="padding:28px 4px 24px;">
    <p style="margin:0 0 16px;${BODY}font-size:22px;font-weight:700;color:${C.strong};">You're on the grid.</p>
    ${paragraph('Two emails a week: last weekend\'s results on Tuesday, this weekend\'s schedule on Thursday.')}
    <p style="margin:24px 0 0;">${button('https://dord.racing', 'Open the calendar')}</p>
  </td></tr>`,
});

// ── Confirmation (double opt-in) ─────────────────────────────────────────────
// With UNSUB_SECRET and RESEND_API_KEY set, a sign-up is stored as 'pending'
// and only becomes 'active' when the address's owner opens the link we email
// (/api/confirm). The sends only read 'active' rows. Without the secret
// the route keeps the old behaviour (active at once, welcome email), so a
// missing secret never breaks sign-up; it is logged instead.
//
// Every success answers with the same message, so the form can't be used to
// find out whether an address is subscribed. A pending address gets at most
// one confirmation email per hour.
const CONFIRM_MESSAGE = "Almost there: check your inbox and confirm your address to start receiving the emails.";
const LEGACY_MESSAGE  = "You're in. Results land on Tuesdays, the weekend schedule on Thursdays.";

function confirmText(link: string): string {
  return `Confirm your subscription to From The Pit Wall.

Someone (hopefully you) asked to receive DORD's racing emails at this address. To confirm, open this link:

${link}

If it wasn't you, ignore this email: nothing will be sent to you.

— The Department of Racing Drivers
dord.racing`;
}

function confirmHtml(link: string): string {
  return emailShell({
    title: 'Confirm your subscription',
    preheader: 'One click and you are on the grid.',
    header: 'welcome',
    rows: `<tr><td style="padding:28px 4px 24px;">
    ${paragraph('Someone (hopefully you) asked to receive From The Pit Wall at this address: last weekend\'s results on Tuesday, this weekend\'s schedule on Thursday.')}
    <p style="margin:8px 0 24px;">${button(link, 'Confirm my subscription')}</p>
    ${paragraph("If it wasn't you, ignore this email: nothing will be sent to you.", C.meta)}
  </td></tr>`,
  });
}

// GET is not supported — return 405 so browsers/crawlers get a clear signal.
export function GET(): Response {
  return new Response('Method Not Allowed', {
    status: 405,
    headers: { Allow: 'POST', 'Content-Type': 'text/plain' },
  });
}

export const POST: APIRoute = async ({ request }) => {
  try {
    // ── Guard: confirm required env vars are present ───────────────────────
    const dbUrl     = (env as any).TURSO_DATABASE_URL  ?? import.meta.env.TURSO_DATABASE_URL;
    const dbToken   = (env as any).TURSO_AUTH_TOKEN    ?? import.meta.env.TURSO_AUTH_TOKEN;
    const resendKey = (env as any).RESEND_API_KEY      ?? import.meta.env.RESEND_API_KEY;
    const fromEmail = ((env as any).RESEND_FROM_EMAIL  ?? import.meta.env.RESEND_FROM_EMAIL)
                      ?? 'DORD Racing <weekly@dord.racing>';

    if (!dbUrl || !dbToken) {
      console.error('[subscribe] Missing TURSO_DATABASE_URL or TURSO_AUTH_TOKEN');
      return json({ error: 'Server configuration error.' }, 500);
    }

    // ── Parse body ─────────────────────────────────────────────────────────
    let email: string;
    let timezone: string | null = null;
    try {
      const body = (await request.json()) as { email?: unknown; timezone?: unknown };
      if (isTimeZone(body?.timezone)) timezone = body.timezone;
      email = (typeof body?.email === 'string' ? body.email : '').trim().toLowerCase();
    } catch {
      return json({ error: 'Invalid request body.' }, 400);
    }

    // ── Validate email ─────────────────────────────────────────────────────
    // 254 characters is the longest address SMTP can deliver.
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: 'Invalid email address.' }, 400);
    }

    // ── Connect to Turso ───────────────────────────────────────────────────
    const db = createClient({ url: dbUrl, authToken: dbToken });
    // Never fails a sign-up: without a zone the emails use Paris time.
    const keepZone = async () => {
      if (!timezone) return;
      try { await saveZone(db, email, timezone); }
      catch (err: any) { console.error('[subscribe] Time zone not saved:', err?.message ?? err); }
    };

    const unsubSecret = ((env as any).UNSUB_SECRET ?? import.meta.env.UNSUB_SECRET ?? '') as string;

    // ── Confirmation mode (double opt-in) ─────────────────────────────────
    if (unsubSecret && resendKey) {
      const found = await db.execute({
        sql:  `SELECT status, subscribed_at >= datetime('now', '-1 hour') AS recent FROM subscribers WHERE email = ?`,
        args: [email],
      });
      const row = found.rows[0];
      // Already subscribed, or a confirmation went out within the hour: say the
      // same thing as for a new address and send nothing.
      if (row && (row.status === 'active' || (row.status === 'pending' && Number(row.recent) === 1))) {
        return json({ ok: true, pending: true, message: CONFIRM_MESSAGE }, 200);
      }

      // Send first: if the email can't go out, nothing is stored and the
      // visitor can simply try again.
      const link = confirmUrl(email, await computeConfirmToken(email, unsubSecret));
      const { error: sendError } = await new Resend(resendKey).emails.send({
        from:    fromEmail,
        to:      email,
        subject: 'Confirm your subscription to From The Pit Wall',
        text:    confirmText(link),
        html:    confirmHtml(link),
      });
      if (sendError) {
        console.error('[subscribe] Resend error (confirmation):', sendError);
        return json({ error: "We couldn't send the confirmation email. Please try again in a moment." }, 502);
      }

      if (row) {
        // An unsubscribed address goes back to 'pending', never straight to 'active'.
        await db.execute({
          sql:  `UPDATE subscribers SET status = 'pending', subscribed_at = datetime('now') WHERE email = ? AND status != 'active'`,
          args: [email],
        });
      } else {
        try {
          await db.execute({
            sql:  "INSERT INTO subscribers (email, status) VALUES (?, 'pending')",
            args: [email],
          });
        } catch (err: any) {
          // A concurrent double-submit inserted it first: the row exists, which is all we need.
          if (!String(err?.message ?? '').includes('UNIQUE')) throw err;
        }
      }
      await keepZone();
      return json({ ok: true, pending: true, message: CONFIRM_MESSAGE }, 200);
    }

    // ── Without the secret: old behaviour (active at once) ────────────────
    if (!unsubSecret) console.error('[subscribe] UNSUB_SECRET is not set: sign-ups are activated without confirmation');

    // ── Duplicate / reactivation check ────────────────────────────────────
    const existing = await db.execute({
      sql:  'SELECT id, status FROM subscribers WHERE email = ?',
      args: [email],
    });

    if (existing.rows.length > 0) {
      const row = existing.rows[0];
      if (row.status === 'active') {
        return json({ ok: true, message: LEGACY_MESSAGE }, 200);
      }
      // Reactivate previously unsubscribed address
      await db.execute({
        sql:  `UPDATE subscribers SET status = 'active' WHERE email = ?`,
        args: [email],
      });
      await keepZone();
      return json({ ok: true, message: LEGACY_MESSAGE }, 200);
    }

    // ── Insert ─────────────────────────────────────────────────────────────
    try {
      await db.execute({
        sql:  "INSERT INTO subscribers (email, status) VALUES (?, 'active')",
        args: [email],
      });
    } catch (err: any) {
      // Concurrent double-submit can slip past the SELECT above; the UNIQUE
      // constraint catches it — treat as "already subscribed", not an error.
      if (String(err?.message ?? '').includes('UNIQUE')) {
        return json({ ok: true, message: LEGACY_MESSAGE }, 200);
      }
      throw err;
    }

    await keepZone();

    // ── Welcome email ──────────────────────────────────────────────────────
    if (resendKey) {
      try {
        const token       = unsubSecret ? await computeUnsubToken(email, unsubSecret) : '';
        const unsubLink   = token
          ? unsubUrl(email, token)
          : `mailto:weekly@dord.racing?subject=unsubscribe`;
        const resend = new Resend(resendKey);
        const { error: resendError } = await resend.emails.send({
          from:    fromEmail,
          to:      email,
          subject: "You're on the grid.",
          text:    WELCOME_TEXT.replace('{UNSUB}', unsubLink),
          html:    welcomeHtml(unsubLink),
          headers: token ? {
            'List-Unsubscribe':      `<mailto:weekly@dord.racing?subject=unsubscribe>, <${unsubLink}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          } : {},
        });
        if (resendError) console.error('[subscribe] Resend error:', resendError);
      } catch (err) {
        console.error('[subscribe] Resend threw:', err);
      }
    }

    return json({ ok: true, message: LEGACY_MESSAGE }, 200);

  } catch (err: any) {
    // Log details server-side only — internal messages (DB errors, URLs)
    // must not reach the client.
    console.error('[subscribe] Unhandled error:', err?.message ?? err);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
};

// ── Helper ─────────────────────────────────────────────────────────────────
// Canonical JSON response: jsonResponse() in src/lib/http.ts (ADR-0001).
function json(body: unknown, status: number): Response {
  return jsonResponse(body, { status });
}
