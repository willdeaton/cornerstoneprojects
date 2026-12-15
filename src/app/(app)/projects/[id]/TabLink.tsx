'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { withFrom } from '@/lib/origins';

/**
 * One row of the overview's "Elsewhere on this job" list. A client component
 * only so it can carry `?from=` (where the job was opened from) onto the tab it
 * links to — the way back shouldn't be lost to a hop through Billing.
 */
export function TabLink({
  href,
  label,
  value,
  badge,
  hint,
}: {
  href: string;
  label: string;
  value: string;
  badge?: React.ReactNode;
  /** A second line under the value, for something worth knowing before you
   *  open the tab — a contract value that has been revised, say. */
  hint?: string;
}) {
  const from = useSearchParams().get('from');
  return (
    <li>
      <Link
        href={withFrom(href, from)}
        className="flex items-start justify-between gap-3 py-2.5 text-sm transition hover:text-brand-green-dark"
      >
        <span className="font-medium text-brand-ink">{label}</span>
        <span className="text-right text-xs text-brand-gray">
          <span className="flex items-center justify-end gap-2">
            {badge}
            {value}
          </span>
          {hint && <span className="tnum mt-0.5 block">{hint}</span>}
        </span>
      </Link>
    </li>
  );
}
