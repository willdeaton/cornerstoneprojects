export type NavItem = { href: string; label: string; exact?: boolean };
export type NavGroupDef = { label: string; items: NavItem[] };

/** Pages under the Settings section: app configuration, users and backups. */
export const SETTINGS_GROUP: NavGroupDef = {
  label: 'Settings',
  items: [
    { href: '/settings', label: 'Company', exact: true },
    { href: '/settings/email', label: 'Email' },
    { href: '/settings/users', label: 'Users' },
    { href: '/settings/activity', label: 'Activity Log' },
    { href: '/settings/backup', label: 'Backup' },
  ],
};

/**
 * Pages under the Data section: the catalogs that feed quotes and scheduling.
 * They still live at /settings/… URLs; only the menu treats them as their own
 * section.
 */
export const DATA_GROUP: NavGroupDef = {
  label: 'Data',
  items: [
    { href: '/settings/customers', label: 'Customers' },
    { href: '/settings/subcontractors', label: 'Subcontractors' },
    { href: '/settings/pricing', label: 'Pricing' },
    { href: '/settings/schedule', label: 'Non-Working Days' },
  ],
};

/** Every page group served by the /settings layout, for its tab strip. */
export const SETTINGS_GROUPS: NavGroupDef[] = [SETTINGS_GROUP, DATA_GROUP];

/** Pages that live under the Time section. */
export const TIME_GROUP: NavGroupDef = {
  label: 'Time',
  items: [
    { href: '/time', label: 'Time Clock' },
    { href: '/timesheets', label: 'Timesheets' },
  ],
};

export function itemActive(item: NavItem, pathname: string) {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(item.href + '/');
}

export function groupActive(group: NavGroupDef, pathname: string) {
  return group.items.some((it) => itemActive(it, pathname));
}
