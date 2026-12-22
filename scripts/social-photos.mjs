/**
 * social-photos.mjs: finds race photos on Wikimedia Commons that are free to
 * use in a post, and fetches the one you choose. Used by social.mjs
 * (`--find-photos`, then `--photo=3`); how-to in docs/social-posts.md.
 *
 * Only public domain, CC0 and CC BY pass. NC (no commercial use), ND (no edits)
 * and SA (the post would have to carry the same licence) are left out.
 */
import { stripHtml } from './lib.mjs';

const FREE = /^(public domain|cc0|cc by \d)/i;
const HEADERS = { 'User-Agent': 'weekly-post-photos/1.0' };

/** Commons asks fast callers to wait; do as it says, a few times. */
async function get(url) {
  for (let turn = 0; turn < 8; turn++) {
    const res = await fetch(url, { headers: HEADERS });
    const wait = Number(res.headers.get('retry-after')) || 10;
    if (res.ok) return res;
    if (res.status !== 429 || wait > 60) throw new Error(`Wikimedia Commons answered ${res.status}. Try again in ${Math.ceil(wait / 60)} min.`);
    console.log(`  … Wikimedia asks to wait ${wait} s`);
    await new Promise((ok) => setTimeout(ok, (wait + 1) * 1000));
  }
  throw new Error('Wikimedia Commons is busy. Try again in a few minutes.');
}

const text = (field) => stripHtml(field?.value ?? '').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

/** Wide enough, landscape, free to use; the first search words that match fill the list first. */
export async function findPhotos(searches, max = 12) {
  const found = new Map();
  for (const words of searches.flatMap((q) => [`${q} haslicense:attribution`, `${q} haslicense:unrestricted`])) {
    if (found.size >= max) break;
    const api = new URL('https://commons.wikimedia.org/w/api.php');
    api.search = new URLSearchParams({ action: 'query', format: 'json', generator: 'search', gsrnamespace: '6', gsrlimit: '50',
      gsrsearch: `${words} filetype:bitmap filew:>1499`, prop: 'imageinfo', iiprop: 'url|size|extmetadata', iiurlwidth: '500' });
    let answer = await (await get(api)).json();
    for (let turn = 0; turn < 6 && /busy/.test(answer.error?.code); turn++) {
      console.log('  … Wikimedia is busy, trying again in 20 s');
      await new Promise((ok) => setTimeout(ok, 20_000));
      answer = await (await get(api)).json();
    }
    if (answer.error) throw new Error(`Wikimedia Commons: ${answer.error.info}`);
    for (const page of Object.values(answer.query?.pages ?? {}).sort((a, b) => a.index - b.index)) {
      const info = page.imageinfo?.[0], meta = info?.extmetadata ?? {}, licence = text(meta.LicenseShortName);
      if (!info || !FREE.test(licence) || info.width < info.height * 1.2 || found.size >= max) continue;
      found.set(page.title, {
        author: text(meta.Artist).slice(0, 80) || 'author not named', licence, year: text(meta.DateTimeOriginal).match(/\b(19|20)\d\d\b/)?.[0] ?? '',
        name: page.title.replace(/^File:|\.\w+$/g, ''), page: info.descriptionurl, thumb: info.thumburl,
        // Commons serves ready-made copies at set widths, and asks scripts to prefer them to the original.
        full: info.width > 1920 ? info.thumburl.replace(/\/\d+px-/, '/1920px-') : info.url,
      });
    }
  }
  return [...found.values()];
}

export const download = async (url) => Buffer.from(await (await get(url)).arrayBuffer());

/** A large copy of one Commons photo, from the link to its page: https://commons.wikimedia.org/wiki/File:… */
export async function commonsPhoto(page) {
  const api = new URL('https://commons.wikimedia.org/w/api.php');
  api.search = new URLSearchParams({ action: 'query', format: 'json', titles: decodeURIComponent(page.split('/wiki/')[1]).replace(/_/g, ' '), prop: 'imageinfo', iiprop: 'url|size', iiurlwidth: '500' });
  const answer = await (await get(api)).json(), info = Object.values(answer.query?.pages ?? {})[0]?.imageinfo?.[0];
  if (!info) throw new Error(`Wikimedia Commons has no photo at ${page}`);
  return download(info.width > 1920 ? info.thumburl.replace(/\/\d+px-/, '/1920px-') : info.url);
}
