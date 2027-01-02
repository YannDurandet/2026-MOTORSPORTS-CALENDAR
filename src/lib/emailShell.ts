/**
 * src/lib/emailShell.ts
 * The look every DORD email shares: the Tuesday results and Thursday schedule
 * (workers/newsletter.ts) and the sign-up emails (pages/api/subscribe.ts).
 *
 * Mail clients have no CSS variables, so the colours are literals: they copy the
 * dark theme in styles/tokens.css and change when it does. Orbitron does not
 * load in Gmail or Outlook, so the title is part of the header image
 * (public/assets/newsletter/email-*.png).
 */

export const C = {
  bg:     '#070b12',  // --bg
  card:   '#0e141e',  // --card-bg
  line:   '#1a2231',  // --border
  chip:   '#223043',  // --chip-bg
  strong: '#ffffff',  // --text-strong
  text:   '#dce4ee',  // --text-main
  soft:   '#c9d3de',  // --text-soft
  muted:  '#93a1b4',  // --text-muted
  meta:   '#7f93a4',  // --text-meta
  accent: '#1556F2',  // --accent
  link:   '#5b83ff',  // --link
};

const SITE = 'https://dord.racing';

export const BODY = "font-family:Inter,system-ui,-apple-system,'Segoe UI',Arial,sans-serif;";
export const MONO = "font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;";

// Apple Mail and iOS Mail load these; the others fall back to the stacks above.
const FONT_FACES = [
  ['Inter', 'inter-latin-var.woff2'],
  ['JetBrains Mono', 'jetbrains-mono-latin.woff2'],
].map(([family, file]) =>
  `@font-face{font-family:'${family}';src:url(${SITE}/assets/fonts/${file}) format('woff2');font-weight:100 900;}`,
).join('');

const HEADERS = {
  wrap:    'DORD · Weekend Wrap',
  weekend: 'DORD · This Weekend',
  welcome: 'DORD · From The Pit Wall',
};

export function button(href: string, label: string): string {
  return `<a href="${href}" style="display:inline-block;padding:13px 26px;border-radius:6px;background:${C.accent};` +
    `color:${C.strong};${MONO}font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;text-decoration:none;">${label}</a>`;
}

export interface Shell {
  title: string;
  /** The line a mail client shows after the subject. */
  preheader: string;
  header: keyof typeof HEADERS;
  /** Table rows, placed between the header image and the footer. */
  rows: string;
  /** Extra footer link, usually unsubscribe. */
  footerLink?: string;
}

export function emailShell({ title, preheader, header, rows, footerLink = '' }: Shell): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${title}</title>
<style>${FONT_FACES}</style>
</head>
<body style="margin:0;padding:0;background:${C.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.bg}" style="background:${C.bg};">
  <tr><td align="center" style="padding:16px 12px 32px;">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;">
      <tr><td>
        <a href="${SITE}"><img src="${SITE}/assets/newsletter/email-${header}.png" width="600" alt="${HEADERS[header]}" border="0" style="display:block;width:100%;height:auto;border-radius:12px;${BODY}font-size:18px;font-weight:700;color:${C.strong};"></a>
      </td></tr>
      ${rows}
      <tr><td style="padding:28px 4px 0;border-top:1px solid ${C.line};">
        <p style="margin:0 0 8px;${MONO}font-size:12px;"><a href="${SITE}" style="color:${C.link};text-decoration:none;">dord.racing</a>${footerLink ? `<span style="color:${C.meta};">&nbsp;&nbsp;·&nbsp;&nbsp;</span>${footerLink}` : ''}</p>
        <p style="margin:0;${MONO}font-size:11px;color:${C.meta};">&copy; The Department of Racing Drivers</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

export const footerLinkStyle = `color:${C.meta};text-decoration:underline;`;
