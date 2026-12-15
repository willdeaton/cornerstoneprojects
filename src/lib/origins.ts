/**
 * Where a visit to a job came from, and how to get back there.
 *
 * A job is reached from four places — the Projects list, the Billing desk, the
 * Schedule, and a Quote — and each of them keeps its own place (tab, filters,
 * scroll) under a list key in `list-state.ts`. The link that opens the job
 * carries `?from=<key>` so the job's "← Back" can return to the right one, and
 * the job's tabs pass the key along so it survives a visit to Billing or Notes.
 *
 * Pure module: no server imports, so it runs in the hubs' client tables and in
 * the server-rendered job layout alike.
 */

export type OriginKey = 'projects' | 'billing' | 'schedule' | 'quotes';

export const ORIGINS: Record<OriginKey, { label: string; fallback: string }> = {
  projects: { label: 'Back to Projects', fallback: '/projects' },
  billing: { label: 'Back to Billing', fallback: '/billing' },
  schedule: { label: 'Back to Schedule', fallback: '/schedule' },
  quotes: { label: 'Back to Quotes', fallback: '/quotes' },
};

export function isOriginKey(v: unknown): v is OriginKey {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(ORIGINS, v);
}

/** The tab segments of a job, as `project-tabs.ts` names them. */
export type JobTab = '' | 'schedule' | 'billing' | 'time' | 'notes' | 'receipts';

/**
 * A link to one job, or one of its tabs, carrying where the link was clicked.
 *
 * `jobHref(12, { from: 'billing', tab: 'schedule' })` → `/projects/12/schedule?from=billing`.
 */
export function jobHref(
  projectId: number,
  opts: { from?: OriginKey | null; tab?: JobTab } = {}
): string {
  const base = opts.tab ? `/projects/${projectId}/${opts.tab}` : `/projects/${projectId}`;
  return opts.from ? `${base}?from=${opts.from}` : base;
}

/**
 * Carry the `from` of the current URL onto another link to the same job — the
 * tab strip and the overview's "elsewhere on this job" list both use it, so no
 * path through the job drops the way back.
 */
export function withFrom(href: string, from: string | null | undefined): string {
  if (!isOriginKey(from)) return href;
  return href.includes('?') ? `${href}&from=${from}` : `${href}?from=${from}`;
}

/**
 * Vet a `?back=` href before linking to it: it has to be a plain in-app path to
 * a job, the desk or the schedule — never a scheme, a host, or anything the
 * browser could read as leaving the app. Anything else falls back to the list.
 */
export function safeBackHref(href: string | null | undefined, fallback: string): string {
  if (!href || typeof href !== 'string') return fallback;
  if (!/^\/(projects|billing|schedule|quotes)(\/[0-9a-z_-]+)*(\?[\w=&%.-]*)?$/i.test(href)) {
    return fallback;
  }
  // `//evil.example` would pass the regex's first slash; a second one is a host.
  if (href.startsWith('//')) return fallback;
  return href;
}
