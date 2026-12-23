import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import sitemap from '@astrojs/sitemap';
import ogImages from './src/integrations/og.ts';
import { currentSeason } from './src/lib/seriesSeasons.ts';

export default defineConfig({
  site: 'https://dord.racing',
  base: '/',
  adapter: cloudflare(),
  integrations: [
    ogImages(),
    sitemap({
      // Keep noindex and redirect-only routes out of the sitemap. Submitting a
      // URL while also serving it `noindex` is a contradiction Google resolves
      // by trusting neither signal.
      filter: (page) => {
        const p = new URL(page).pathname;
        if (p.startsWith('/embed/')) return false;          // <meta robots=noindex>
        if (p === '/home-past') return false;               // a fragment of the home page
        if (/^\/(ig|x|yd)\/?$/.test(p)) return false;       // 301s to / with UTM tags
        if (p === '/newsletter/thank-you') return false;    // <meta robots=noindex>
        // The season a series hub is showing names the hub as its canonical URL.
        const season = p.match(/^\/series\/([^/]+)\/(\d{4})\/?$/);
        if (season && Number(season[2]) === currentSeason(season[1])) return false;
        return true;
      },
    }),
  ],
  // Redirects live in public/_redirects (one file, so Cloudflare never sees
  // a path twice and rule order is under our control).
  build: {
    format: 'file',
  },
});
