/** Absolute URL of a page's generated share image (written after the build by src/integrations/og.ts). */
export const ogPath = (path: string) => `https://dord.racing/og/${path.replace(/^\/+/, '')}.png`;

/** The home page's share image (a JPEG, written by the same integration). */
export const HOME_OG_IMAGE = 'https://dord.racing/og/home.jpg';
