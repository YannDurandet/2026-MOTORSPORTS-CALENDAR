/**
 * src/lib/subscriberZones.ts
 * Each subscriber's time zone, so the Thursday email shows their own times.
 * Saved at sign-up (the browser's zone), changed from the link in that email
 * (/api/timezone). A table of its own, created on first use, so nothing has to
 * be run by hand on the live database. No row means Paris time.
 */

export const DEFAULT_ZONE = 'Europe/Paris';

const TABLE = `CREATE TABLE IF NOT EXISTS subscriber_zones (
  email    TEXT NOT NULL PRIMARY KEY,
  timezone TEXT NOT NULL
)`;

interface Db {
  execute(query: any): Promise<{ rows: any[] }>;
}

/** True for a zone this runtime can format, e.g. "Pacific/Auckland". */
export function isTimeZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !zone || zone.length > 64) return false;
  try { new Intl.DateTimeFormat('en-GB', { timeZone: zone }); return true; } catch { return false; }
}

export async function saveZone(db: Db, email: string, zone: string): Promise<void> {
  await db.execute(TABLE);
  await db.execute({
    sql:  'INSERT INTO subscriber_zones (email, timezone) VALUES (?, ?) ON CONFLICT(email) DO UPDATE SET timezone = excluded.timezone',
    args: [email, zone],
  });
}

/** address → zone, for the addresses that have one. */
export async function loadZones(db: Db): Promise<Map<string, string>> {
  await db.execute(TABLE);
  const { rows } = await db.execute('SELECT email, timezone FROM subscriber_zones');
  return new Map(rows.filter(r => isTimeZone(r.timezone)).map(r => [r.email as string, r.timezone as string]));
}
