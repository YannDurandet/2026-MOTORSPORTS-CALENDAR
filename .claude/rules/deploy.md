---
paths:
  - ".github/**"
  - "workers/**"
  - "wrangler.toml"
  - "db/**"
  - "src/pages/api/**"
  - "astro.config.mjs"
---

## Deployment
Three separate Cloudflare Workers, hence three configs — this is intentional, not a duplicate:

| File | Deploys | Notes |
|---|---|---|
| `wrangler.toml` | the Astro site | via `@astrojs/cloudflare` |
| `workers/wrangler.toml` | `dord-newsletter` | `cd workers && npx wrangler deploy --config wrangler.toml`; crons `0 8 * * TUE` (results) and `0 8 * * THU` (weekend schedule). The `--config` is needed once the site has been built in the same checkout: the build writes `.wrangler/deploy/config.json` at the root, and Wrangler won't choose between the two |
| `drive/wrangler.toml` | `dord-drive`, the driving game at drive.dord.racing | plain static files; `.github/workflows/deploy-drive.yml` deploys it on a push to `main` that touches `drive/` |

A push to `main` is built twice: by GitHub Actions (`deploy.yml`) and by Cloudflare Workers Builds, which also builds every PR. Both must run the checks, or a change that fails them can still go live through the other. Cloudflare's build command is set in its dashboard (the site's Worker → Settings → Build): keep it at `npm run check && npm run build`. The **Version command** on the same page runs for every other branch: keep it at `npx wrangler versions upload`. With `npx wrangler deploy` there, every push to any branch replaces the live site, merged or not (it did until 2026-12-22).

`db/schema.sql` is the Turso subscriber schema. Run once, by hand:
`npx turso db shell dord-subscribers < db/schema.sql`

Secrets are Cloudflare/Worker secrets, never committed: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `CRON_SECRET`, `UNSUB_SECRET`.

### Cloudflare-native alternative (parked — decision 2026-11-28)
The newsletter could run 100% on Cloudflare: D1 instead of Turso, Email Service
(`[[send_email]]` binding) instead of Resend. The migration exists as commit
`abe4321` (undone by `8b8b824`; bring it back with `git revert 8b8b824`).
Pricing rule: the Free plan can send ONLY to verified destination addresses
(max 200 per account, each verified by hand via a Cloudflare email); sending to
arbitrary recipients needs Workers Paid ($5/mo, 3,000 emails/mo included, then
$0.35 per 1,000). **Decision (Yann, 2026-11-28): stay on Turso + Resend until the
list is big enough to justify Paid — revisit around April 2027.**
