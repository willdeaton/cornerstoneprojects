import type { Role } from '@/lib/auth';

/**
 * The tabs of one job's page — two of them.
 *
 * The overview is the job: status, its schedule, its billing and the time on
 * it, stacked on one page, because running a job means reading those together
 * and the trips between four tabs were the clunk. Notes, files and receipts are
 * the paperwork that came with it, and sit on the second.
 *
 * `managerOnly` is the tab's real access rule, applied by the tab's own page as
 * well as read here, so a hidden tab is also an unreachable one. Nothing is
 * gated by hiding a link alone. The billing and receipts *sections* on these
 * tabs are gated the same way inside the page that draws them.
 */
export interface ProjectTab {
  /** Appended to /projects/[id] — empty string is the overview itself. */
  segment: string;
  label: string;
  /** What the tab is called for somebody who can see the money on it. */
  billerLabel?: string;
  /** Admins and managers only (billing, and the money behind it). */
  managerOnly?: boolean;
}

export const PROJECT_TABS: ProjectTab[] = [
  { segment: '', label: 'Overview' },
  // `/projects/[id]/schedule`, `/billing`, `/time`, `/files` and `/receipts`
  // still exist as redirects, so links from before the merge keep working.
  { segment: 'notes', label: 'Notes & Files', billerLabel: 'Notes, Files & Receipts' },
];

/** Whether a role may open a given tab. */
export function canSeeTab(tab: ProjectTab, role: Role): boolean {
  if (!tab.managerOnly) return true;
  return role === 'admin' || role === 'manager';
}

/** The tabs a role actually gets, labelled for that role. */
export function tabsForRole(role: Role): ProjectTab[] {
  const biller = role === 'admin' || role === 'manager';
  return PROJECT_TABS.filter((t) => canSeeTab(t, role)).map((t) => ({
    ...t,
    label: biller && t.billerLabel ? t.billerLabel : t.label,
  }));
}

export function tabHref(projectId: number, tab: ProjectTab): string {
  return tab.segment ? `/projects/${projectId}/${tab.segment}` : `/projects/${projectId}`;
}
