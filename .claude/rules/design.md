---
paths:
  - "src/**/*.astro"
  - "src/styles/**"
---

## Design tokens
`src/styles/tokens.css` holds every colour, font family, font size, radius, shadow and series colour. It is imported once, before `global.css`, in `BaseLayout.astro`. Rules:

- Site CSS (`global.css` and `.astro` `<style>` blocks) uses `var(--token)`, never literals. `npm run check` enforces this via `scripts/check-tokens.mjs`. If nothing fits, add a token to `tokens.css`.
- Naming is `--{role}-{tier}`, e.g. `--text-muted`, `--line-subtle`, `--surface-raised`, `--fs-sm`. A `-N` suffix (`--text-soft-4`) is a legacy near-duplicate kept for pixel parity: don't reach for it in new code, use the tier's canonical token.
- Roles are split on purpose (`--text-*`, `--line-*`, `--surface-*`/`--card-bg*`). Pick by what the colour does, not by matching the hex.
- Series tokens keep the `--{slug}` / `--{slug}-c` pattern because templates build them from slugs. Per-series `-tag` (tag background adjusted for AA — flat for some, gradient for f1a/fe/wrc/supercars/gtwce/nls) and `-tint` (active filter chip, derived with `color-mix` from `-c`/brand — never hand-type one) live alongside. They mirror the **Series** collection and `Series/{slug}` paint styles in the Figma file.
- Fonts: `--font-mono` (JetBrains Mono) for UI, labels, times; `--font-body` (Inter) for prose; `--font-title` (Orbitron) **only** for page titles (`h1`, series hero, newsletter hero) and big section headers (calendar months, FAQ, newsletter banner) and article titles on previews (`PostCard.astro`). Files are self-hosted in `public/assets/fonts/` and precached in `public/sw.js` — bump `VERSION` there when fonts change.
- Floors: `--text-meta` is the dimmest readable text (passes AA on `--bg`, `--card-bg`, `--surface-raised`); `--text-dim*`/`--text-faint*` alias it. `--fs-3xs*`/`--fs-2xs*` alias `--fs-xs` (0.7rem).
- Widths: four tiers in `tokens.css`, `--w-prose` (64ch, running text, ~80–85 characters a line), `--w-content` (960px, tables/lists/FAQ), `--w-wide` (1400px, card grids) and `--w-page` (1800px, the container; only the home calendar uses all of it). Don't write a literal `max-width` for a content block. Put `main-section--content` on `<main>` for row-by-row pages (series, season, watch); it left-aligns the capped column with the page title (centre it by changing `margin-inline: 2% auto` to `auto` in `global.css`). Running text gets `--w-prose` via the list at the end of `global.css`: add new paragraph classes there.
- Out of scope: email HTML (`api/subscribe.ts`, `workers/newsletter.ts`, since mail clients lack CSS variables), `api/unsubscribe.ts`, the embed iframe (own local tokens + light theme), `<meta name="theme-color">` (a literal, kept in step by the theme script), the OG share cards (always dark).

### Light / dark theme
Dark is the base and the default; light is an override block, so adding light mode did not touch a single dark value.

- **Where.** `tokens.css` declares the dark theme under `:root, .theme-dark`, and a `:root[data-theme="light"]` block at the end that redeclares only what differs. Fonts, sizes, radii, series colours and series tags are shared. Image scrims (`--scrim`, `--scrim-banner*`, `--scrim-hero`, `--scrim-card`) and `--brand-*` stay dark in both themes on purpose.
- **Who sets it.** An inline script in `BaseLayout.astro` `<head>` sets `<html data-theme>` before first paint: the choice stored under `localStorage['dord-theme']`, else the OS `prefers-color-scheme`. The module script further down (`applyTheme`) keeps it in sync: the switch in `Nav.astro` (`.theme-toggle`, label "Dark mode" + `aria-pressed`), live OS changes, and other tabs. The toggle stores a value only when it differs from the OS, so flipping back returns to "follow the OS". Without JS the site stays dark.
- **New colour token.** Declare it in the base block first (otherwise `.theme-dark` areas inherit the light value), then give it a light value. Check AA in both themes; the light text tiers are tuned so every readable one passes on `--bg`, `--card-bg` and `--surface-raised`.
- **Areas on photography keep white text.** Put `class="theme-dark"` on the container (newsletter banner, newsletter and thank-you heroes, track hero, track-browser card images, series-index image cards). It re-applies the dark tokens inside a light page. Don't use it for ordinary cards.
- **White-stroke `<img>` artwork** (nav and social icons, track maps) can't take `currentColor`, so it uses `filter: var(--icon-filter)` / `var(--map-filter)`: `none` in dark, `invert(1)` in light, reset by `.theme-dark`. Rally rows show a national flag, not a map: the `-wrc.svg` images carry `.is-flag` to opt out of the inversion. Inline SVG that needs to follow the theme should use `currentColor`.
- **Red as text.** Use `--accent-red`, not `--f1`: the series red is 3.7:1 on white.

## Accessibility checklist (WCAG 2.2 AA)
Run this before merging any new feature or page:

- [ ] Every new text/background color pairing passes AA (4.5:1 normal text, 3:1 large/UI) **in both themes**. Prefer `--text-muted`/`--text-meta` for secondary meta text. Nothing dimmer than `--text-meta` for text.
- [ ] Every new interactive element is keyboard-operable: Tab-reachable, Enter/Space activates, has a visible focus ring (not just `outline: none`).
- [ ] Every new icon/SVG has `aria-hidden="true"` if decorative, or an accessible name (`aria-label`/`<title>`) if it conveys information.
- [ ] Every color-coded element (series tags, status indicators) also conveys meaning via text — color is never the sole indicator.
- [ ] Every new page has `<main id="main-content">` as the primary landmark, with a skip link already present in `BaseLayout.astro`.
- [ ] Toggle/disclosure buttons carry `aria-expanded` and update it in JS. Filter/toggle buttons carry `aria-pressed`.
- [ ] Any new animation/transition is suppressed under `@media (prefers-reduced-motion: reduce)`.
- [ ] Flag `<img>` alt text uses the full country name, not the ISO code.
- [ ] No new font sizes below `0.7rem` (`--fs-xs`) for meta/label text, and no new body text below `0.85rem` (`--fs-base`).
