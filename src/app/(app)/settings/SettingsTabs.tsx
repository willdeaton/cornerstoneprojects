'use client';

import { usePathname } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { NavTabs } from '../NavTabs';
import { SETTINGS_GROUP, SETTINGS_GROUPS, groupActive } from '../nav-config';

const SUBTITLES: Record<string, string> = {
  Settings: 'App configuration, company info, users and backups',
  Data: 'Customers, subcontractors, pricing and non-working days',
};

/**
 * Header + tabs for the pages within the currently-active group. The group
 * itself (Settings / Data) is chosen from the sidebar; here we title the page
 * after it and show its pages as tabs.
 */
export function SettingsTabs() {
  const pathname = usePathname();
  // The Customers pages carry their own header and are reached from the
  // sidebar's Data flyout, so the group header and tab strip would only
  // repeat that menu above them.
  if (pathname === '/settings/customers' || pathname.startsWith('/settings/customers/')) return null;
  const group = SETTINGS_GROUPS.find((g) => groupActive(g, pathname)) ?? SETTINGS_GROUP;
  return (
    <>
      <PageHeader title={group.label} subtitle={SUBTITLES[group.label]} />
      <NavTabs items={group.items} />
    </>
  );
}
