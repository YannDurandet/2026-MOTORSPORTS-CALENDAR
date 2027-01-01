// ============================================================================
// verify.mjs — open the built site like a visitor and try to break it
// ============================================================================
//
//   npm run build && npm run verify                    one page per template
//   npm run verify -- /watch /tracks/monza             only these pages
//   npm run verify -- --all                            every page in the sitemap, phone size, dark
//   npm run verify -- --live                           dord.racing itself
//
// `npm run check` proves the data and the tokens are consistent. This proves the
// pages work: each one is opened at phone and desktop size, in both themes, and the
// search, the theme switch, the series filter and the event panels are used.
//
// Screenshots go to .verify/ (gitignored). Exit code 1 when anything fails.
//
// Needs Playwright and Chrome, which are not dependencies of the site:
//   npm i --no-save playwright && npx playwright install chromium
// ============================================================================

import { createServer } from 'node:http';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { ROOT } from './lib.mjs';

const DIST = join(ROOT, 'dist/client');
const SHOTS = join(ROOT, '.verify');
const args = process.argv.slice(2);
const live = args.includes('--live');
const all = args.includes('--all');
const asked = args.filter((a) => a.startsWith('/'));

const VIEWPORTS = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } };
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2', '.webm': 'video/webm', '.mp4': 'video/mp4', '.xml': 'application/xml',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.ics': 'text/calendar',
};

function loadPlaywright() {
  const roots = [join(ROOT, 'package.json')];
  try { roots.push(join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'x.js')); } catch { /* no npm */ }
  for (const root of roots) {
    try { return createRequire(root)('playwright'); } catch { /* try the next place */ }
  }
  console.error('Playwright is missing. Run: npm i --no-save playwright && npx playwright install chromium');
  process.exit(2);
}

/** The static half of the site, with Cloudflare's `/page` → `page.html` rule. */
function serve() {
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname));
    const file = [path, `${path}.html`, join(path, 'index.html')]
      .map((p) => join(DIST, p))
      .find((p) => p.startsWith(DIST) && existsSync(p) && statSync(p).isFile());
    if (!file) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

function sitemapPages() {
  const xml = readFileSync(join(DIST, 'sitemap-0.xml'), 'utf8');
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url).pathname.replace(/(.)\/$/, '$1'));
}

/** One page per template, picked from the build so a renamed page can't be missed. */
function samplePages() {
  const seen = new Map();
  for (const path of sitemapPages()) {
    const parts = path.split('/').filter(Boolean);
    const template = parts.length < 2 ? path
      : `/${parts[0]}/${parts.slice(1).map((p) => (/^\d{4}$/.test(p) ? 'year' : 'slug')).join('/')}`;
    if (!seen.has(template)) seen.set(template, path);
  }
  return [...seen.values()];
}

const problems = [];
const fail = (where, what) => problems.push(`${where}: ${what}`);

/** Runs in the page: what a visitor or a search engine would trip over. */
function inspect() {
  const out = [];
  // The page clips sideways overflow (`overflow-x: clip`), so content that is too wide is
  // cut off instead of scrolling: look for text and controls past the right edge. A box
  // that scrolls or clips on purpose (a table, a filter strip, a map) vouches for its own.
  const cut = [...document.querySelectorAll('main *, footer *, header *')].filter((el) => {
    if (el.closest('svg') || !(el.matches('a, button, img, input, select') || [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))) return false;
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height || (box.right <= innerWidth + 1 && box.left >= -1)) return false;
    if (getComputedStyle(el).visibility === 'hidden') return false;
    for (let up = el; up && up !== document.body; up = up.parentElement) {
      if (getComputedStyle(up).overflowX !== 'visible' || getComputedStyle(up).position === 'fixed') return false;
    }
    return true;
  });
  if (cut.length) out.push(`${cut.length} things cut off at the screen edge, first: "${(cut[0].textContent.trim() || cut[0].outerHTML).slice(0, 50)}" (${cut[0].className || cut[0].tagName})`);
  if (!document.querySelector('main#main-content')) out.push('no <main id="main-content">');
  const h1 = document.querySelectorAll('h1').length;
  if (h1 !== 1) out.push(`${h1} h1 headings`);
  if (document.title.length > 60) out.push(`title is ${document.title.length} characters`);
  // Desktop hides the <br> in a title (global.css), so the words either side need their own space.
  const glued = [...document.querySelectorAll('h1 br')].find((br) => getComputedStyle(br).display === 'none'
    && /\S$/.test(br.previousSibling?.textContent ?? '') && /^\S/.test(br.nextSibling?.textContent ?? '')
    && !(br.nextElementSibling && getComputedStyle(br.nextElementSibling).display === 'block'));
  if (glued) out.push(`title words run together: "${glued.parentElement.textContent.trim()}"`);
  const noAlt = document.querySelectorAll('img:not([alt])').length;
  if (noAlt) out.push(`${noAlt} images without alt`);
  // Other sites' photos (Wikimedia) are skipped: a sandbox often can't reach them.
  const broken = [...document.images].filter((i) =>
    i.complete && i.currentSrc.startsWith(location.origin) && !i.naturalWidth);
  if (broken.length) out.push(`${broken.length} broken images, first: ${broken[0].currentSrc}`);
  const nameless = [...document.querySelectorAll('button, a[href]')].filter((el) =>
    el.getClientRects().length && !el.textContent.trim() && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')
    && !el.title && !el.querySelector('img[alt]:not([alt=""]), svg title, [aria-label]'));
  if (nameless.length) out.push(`${nameless.length} buttons or links with no name, first: ${nameless[0].outerHTML.slice(0, 90)}`);
  return out;
}

/** The home page's moving parts, used the way a visitor uses them. */
async function useHome(page, where) {
  const step = async (name, run) => {
    try { await run(); } catch (e) { fail(where, `${name}: ${String(e.message ?? e).split('\n')[0]}`); }
  };
  await step('theme switch', async () => {
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme ?? 'dark');
    const before = await theme();
    await page.evaluate(() => /** @type {HTMLElement} */ (document.querySelector('.theme-toggle')).click());
    if ((await theme()) === before) throw new Error('nothing changed');
    await page.evaluate(() => /** @type {HTMLElement} */ (document.querySelector('.theme-toggle')).click());
  });
  await step('event panel', async () => {
    const toggle = page.locator('.ev-toggle:visible').first();
    const before = await toggle.getAttribute('aria-expanded');
    await toggle.click();
    if ((await toggle.getAttribute('aria-expanded')) === before) throw new Error('did not open');
  });
  await step('past events', async () => {
    const box = page.locator('#past-events-container');
    if (await box.isHidden()) return; // nothing is over yet
    await box.locator('summary').click();
    // These rows come from /home-past: wait for them, then open one.
    const toggle = box.locator('.ev-toggle').first();
    await toggle.click({ timeout: 5000 });
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') throw new Error('a past event did not open');
    await box.locator('summary').click();
  });
  await step('search', async () => {
    await page.keyboard.press('/');
    await page.keyboard.type('monza', { delay: 20 });
    await page.locator('a[href*="monza"]:visible').first().waitFor({ timeout: 5000 });
    await page.keyboard.press('Escape');
  });
}

const playwright = loadPlaywright();
if (!live && !existsSync(join(DIST, 'index.html'))) {
  console.error('No build found. Run: npm run build');
  process.exit(2);
}
const server = live ? null : await serve();
const base = live ? 'https://dord.racing' : `http://127.0.0.1:${server.address().port}`;
const pages = asked.length ? asked : all ? sitemapPages() : samplePages();
const sizes = all ? ['phone'] : ['phone', 'desktop'];
const themes = all ? ['dark'] : ['dark', 'light'];
rmSync(SHOTS, { recursive: true, force: true });
mkdirSync(SHOTS, { recursive: true });

async function visit(context, path, size, theme) {
  const where = `${path} (${size}, ${theme})`;
  const page = await context.newPage();
  page.on('pageerror', (e) => fail(where, `script error: ${e.message}`));
  page.on('response', (r) => {
    const url = new URL(r.url());
    // The on-demand routes need the Worker, which a static server doesn't have.
    if (url.origin === base && r.status() >= 400 && (live || !url.pathname.startsWith('/api/'))) {
      fail(where, `${r.status()} on ${url.pathname}`);
    }
  });
  try {
    await page.goto(base + path, { waitUntil: all ? 'domcontentloaded' : 'load' });
    await page.waitForTimeout(250);
    for (const problem of await page.evaluate(inspect)) fail(where, problem);
    if (path === '/') await useHome(page, where);
    if (!all) {
      const name = `${path === '/' ? 'home' : path.slice(1).replaceAll('/', '_')}-${size}-${theme}.jpg`;
      await page.screenshot({ path: join(SHOTS, name), type: 'jpeg', quality: 70 });
    }
  } catch (e) {
    fail(where, `could not be checked: ${String(e.message ?? e).split('\n')[0]}`);
  }
  await page.close();
}

const browser = await playwright.chromium.launch().catch(() => playwright.chromium.launch({ channel: 'chrome' }));
for (const size of sizes) {
  for (const theme of themes) {
    const context = await browser.newContext({
      viewport: VIEWPORTS[size], colorScheme: theme, serviceWorkers: 'block', reducedMotion: 'reduce',
    });
    const queue = [...pages];
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let path = queue.shift(); path; path = queue.shift()) await visit(context, path, size, theme);
    }));
    await context.close();
  }
}
await browser.close();
server?.close();

console.log(`Opened ${pages.length} pages (${sizes.join(' and ')}, ${themes.join(' and ')}) on ${base}`);
if (!all) console.log('Screenshots: .verify/');
if (problems.length) {
  console.log(`\n${problems.length} problems:\n${problems.map((p) => `  ✗ ${p}`).join('\n')}`);
  process.exit(1);
}
console.log('✓ Nothing broken.');
