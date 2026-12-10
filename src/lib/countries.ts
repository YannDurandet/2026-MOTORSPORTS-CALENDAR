/**
 * Country name ↔ ISO 3166-1 alpha-2 code conversion and flag URLs — the one
 * home for these (split out of results.ts in governance round 5, ADR-0004).
 *
 * tracks.json/calendar.json mix all three spellings ("USA", "GB", "SE"),
 * so there is exactly one place that normalises them. Pure: no data imports,
 * usable from pages, components, workers and the OG integration alike.
 */

/** English country name as used in the data ("UK", "USA", "Germany") → ISO code. */
export function normalizeCountry(name: string): string {
  const map: Record<string, string> = {
    'Australia': 'AU', 'Austria': 'AT', 'Azerbaijan': 'AZ', 'Bahrain': 'BH',
    'Belgium': 'BE', 'Brazil': 'BR', 'Canada': 'CA', 'China': 'CN',
    'Czech Republic': 'CZ', 'France': 'FR', 'Germany': 'DE', 'Hungary': 'HU',
    'Indonesia': 'ID', 'Ireland': 'IE', 'Italy': 'IT', 'Japan': 'JP',
    'Latvia': 'LV', 'Macau': 'MO', 'Malaysia': 'MY', 'Mexico': 'MX',
    'Monaco': 'MC', 'Netherlands': 'NL', 'New Zealand': 'NZ', 'Isle of Man': 'IM', 'Portugal': 'PT',
    'Qatar': 'QA', 'Saudi Arabia': 'SA', 'Singapore': 'SG', 'South Korea': 'KR',
    'Spain': 'ES', 'Sweden': 'SE', 'Thailand': 'TH', 'UAE': 'AE',
    'UK': 'GB', 'USA': 'US',
  };
  return map[name] ?? '';
}


const isoToName: Record<string, string> = {
  'AU': 'Australia', 'AT': 'Austria', 'AZ': 'Azerbaijan', 'BH': 'Bahrain',
  'BE': 'Belgium', 'BR': 'Brazil', 'CA': 'Canada', 'CN': 'China',
  'CZ': 'Czech Republic', 'FR': 'France', 'DE': 'Germany', 'HU': 'Hungary',
  'ID': 'Indonesia', 'IE': 'Ireland', 'IT': 'Italy', 'JP': 'Japan',
  'LV': 'Latvia', 'MO': 'Macau', 'MY': 'Malaysia', 'MX': 'Mexico',
  'MC': 'Monaco', 'NL': 'Netherlands', 'NZ': 'New Zealand', 'IM': 'Isle of Man', 'PT': 'Portugal',
  'QA': 'Qatar', 'SA': 'Saudi Arabia', 'SG': 'Singapore', 'KR': 'South Korea',
  'ES': 'Spain', 'SE': 'Sweden', 'TH': 'Thailand', 'AE': 'UAE',
  'GB': 'United Kingdom', 'US': 'United States',
  // Rally countries (WRC / ERC bases)
  'KE': 'Kenya', 'HR': 'Croatia', 'GR': 'Greece', 'EE': 'Estonia',
  'FI': 'Finland', 'PY': 'Paraguay', 'CL': 'Chile', 'PL': 'Poland',
};

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

/** "GB" → "United Kingdom". Codes missing from the table above get the
 *  runtime's English name ("CH" → "Switzerland") rather than the bare code. */
export function countryName(code: string): string {
  if (isoToName[code]) return isoToName[code];
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code;   // not a valid region code
  }
}

/** English region name → ISO code, for names the table above lacks
 *  ("Argentina", "Türkiye" in calendar.json venues). */
const isoByName = (() => {
  const m = new Map<string, string>();
  for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
    const code = String.fromCharCode(a, b);
    try { const n = regionNames.of(code); if (n && n !== code) m.set(n, code); } catch { /* not a region */ }
  }
  return m;
})();

/** schema.org addressCountry wants the two-letter ISO code. tracks.json names
 *  ("USA", "UK", "Germany") map through normalizeCountry(), other names
 *  through the runtime's region names, and codes ("SE") pass through. */
export function isoCountry<T extends string | undefined>(country: T): T | string {
  if (!country) return country;
  return normalizeCountry(country) || isoByName.get(country) || country;
}

/** URL of a flag SVG ("GB" → "{base}/assets/flags/GB.svg"). Not a 2-letter code → "". */
export function flagSrc(code: string, base: string): string {
  if (!code || code.length !== 2) return '';
  return `${base}/assets/flags/${code.toUpperCase()}.svg`;
}
