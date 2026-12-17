import 'server-only';
import { getDb } from './db';
import { DEFAULT_LOGO } from './branding';

/**
 * Uploaded branding logos.
 *
 * Logos are stored as base64 `data:` URLs in the generic key/value `settings`
 * table (the same approach used for project file uploads), so no filesystem
 * writes are needed and the images survive on any hosted Postgres.
 *
 * Three independent slots:
 *   - full     : the wide logo shown in the app sidebar and sign-in screen.
 *   - icon     : a square mark shown when the sidebar is collapsed.
 *   - estimate : the logo printed on customer-facing quote / estimate PDFs.
 *
 * Any slot left empty falls back sensibly (see getBranding()).
 */
export type LogoKind = 'full' | 'icon' | 'estimate';

const KEY: Record<LogoKind, string> = {
  full: 'logo_full',
  icon: 'logo_icon',
  estimate: 'logo_estimate',
};

export interface Branding {
  /** Wide sidebar / login logo. Falls back to the committed default file. */
  full: string;
  /** Square collapsed-sidebar mark, or null when none is uploaded. */
  icon: string | null;
  /** Estimate PDF logo. Falls back to the full logo. */
  estimate: string;
}

/**
 * Where the browser fetches each logo from.
 *
 * The sidebar is on every page, so the logo used to ride along inside every
 * page's payload as a multi-megabyte base64 string the browser could never
 * cache. Pages now get a plain URL instead: an uploaded logo is served by
 * /api/branding/<kind>, versioned by its upload time so the browser keeps it
 * for good and a fresh upload still shows at once. The slots fall back the same
 * way getBranding() does. Only the row's timestamp is read here — never the
 * image bytes.
 */
export async function getBrandingUrls(): Promise<Branding> {
  const db = await getDb();
  const { rows } = await db.query(
    'SELECT key, updated_at FROM settings WHERE key = ANY($1) AND value IS NOT NULL',
    [[KEY.full, KEY.icon, KEY.estimate]]
  );
  const uploaded = new Map(rows.map((r) => [r.key as string, r.updated_at as string]));
  const url = (kind: LogoKind): string | null => {
    const at = uploaded.get(KEY[kind]);
    if (!at) return null;
    const version = new Date(at).getTime();
    return `/api/branding/${kind}?v=${Number.isFinite(version) ? version : 0}`;
  };
  const full = url('full') || DEFAULT_LOGO;
  return {
    full,
    icon: url('icon'),
    estimate: url('estimate') || full,
  };
}

/** One uploaded logo's bytes, decoded from its stored data URL, or null when none is uploaded. */
export async function getLogo(
  kind: LogoKind
): Promise<{ bytes: Buffer; mime: string; updatedAt: string } | null> {
  const db = await getDb();
  const { rows } = await db.query('SELECT value, updated_at FROM settings WHERE key = $1', [
    KEY[kind],
  ]);
  const value = rows[0]?.value as string | undefined;
  if (!value) return null;
  // Stored as a data URL: data:<mime>;base64,<payload>
  const comma = value.indexOf(',');
  const header = comma >= 0 ? value.slice(0, comma) : '';
  const mime = /^data:([^;,]+)/.exec(header)?.[1] || 'image/png';
  const base64 = comma >= 0 ? value.slice(comma + 1) : value;
  return { bytes: Buffer.from(base64, 'base64'), mime, updatedAt: rows[0].updated_at as string };
}

/**
 * Read all three logo slots as data URLs, applying fallbacks.
 *
 * Pages should use getBrandingUrls(): this carries the full image bytes and is
 * for the places that need them inline, such as a PDF rendered from the page.
 */
export async function getBranding(): Promise<Branding> {
  const db = await getDb();
  const { rows } = await db.query(
    'SELECT key, value FROM settings WHERE key = ANY($1)',
    [[KEY.full, KEY.icon, KEY.estimate]]
  );
  const map = new Map(rows.map((r) => [r.key as string, r.value as string]));
  const full = map.get(KEY.full) || DEFAULT_LOGO;
  return {
    full,
    icon: map.get(KEY.icon) || null,
    estimate: map.get(KEY.estimate) || full,
  };
}

/** Upsert (dataUrl) or clear (null) a single logo slot. */
export async function setLogo(kind: LogoKind, dataUrl: string | null): Promise<void> {
  const db = await getDb();
  const key = KEY[kind];
  if (dataUrl === null) {
    await db.query('DELETE FROM settings WHERE key = $1', [key]);
    return;
  }
  await db.query(
    `INSERT INTO settings (key, value, updated_at)
       VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, dataUrl]
  );
}
