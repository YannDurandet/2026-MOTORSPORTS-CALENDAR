/**
 * The one HTML-escaping implementation (ADR-0004). Pure and isomorphic: used
 * by server routes (src/pages/api/*), by Astro frontmatter, and by inline
 * browser scripts (BaseLayout search, embed pages). Any other local
 * `escapeHtml`/`esc` definition is rejected by scripts/check-architecture.mjs
 * (rule A4).
 *
 * Escapes `&`, `<`, `>`, `"` — safe for both text content and double-quoted
 * attribute values, so one function covers both former `escapeHtml` and
 * `escAttr` variants.
 */
export const escapeHtml = (s: string): string =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
