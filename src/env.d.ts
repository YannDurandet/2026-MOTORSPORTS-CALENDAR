/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** "true" turns on Awin tracking. Read at build time: set it as a GitHub Actions variable (deploy.yml), not in Cloudflare. */
  readonly PUBLIC_AFFILIATE_LINKS_ENABLED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Env {
  /** D1 binding — newsletter subscriber list (db/schema.sql). Replaces Turso. */
  DB: D1Database;
  /** Cloudflare Email Service `send_email` binding. Replaces Resend. */
  EMAIL: SendEmail;
  /** Plain var (wrangler.toml): From: address for newsletter mail. */
  FROM_EMAIL?: string;
  CRON_SECRET: string;
  /** HMAC key for unsubscribe and sign-up confirmation tokens (src/lib/unsub-token.ts). */
  UNSUB_SECRET: string;
}

type Runtime = import('@astrojs/cloudflare').Runtime<Env>;

declare namespace App {
  interface Locals extends Runtime {}
}
