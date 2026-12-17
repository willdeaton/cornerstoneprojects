'use client';

import { useRouter } from 'next/navigation';
import type { UserRow } from '@/lib/data';
import { shortDate, money } from '@/lib/format';
import { ROLE_BADGE } from './user-badges';

/**
 * Every user, one row each. Opening a row goes to the user's own page, where
 * everything about the account — role, manager, rate, scheduling, email,
 * time and activity — lives and is changed. The row itself holds no actions.
 */
export function UsersTable({ users, meId }: { users: UserRow[]; meId: number }) {
  const router = useRouter();

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-black/5 text-left text-xs uppercase tracking-wide text-brand-gray">
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Email</th>
              <th className="px-4 py-3 font-semibold">Role</th>
              <th className="px-4 py-3 font-semibold">Manager</th>
              <th className="px-4 py-3 font-semibold">Rate</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Added</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr
                key={u.id}
                onClick={() => router.push(`/settings/users/${u.id}`)}
                className="cursor-pointer border-b border-black/5 transition-colors duration-100 last:border-0 hover:bg-black/[0.02]"
              >
                <td className="px-4 py-3 font-semibold text-brand-ink">
                  {u.name}
                  {u.id === meId && (
                    <span className="ml-2 text-xs font-normal text-brand-gray">(you)</span>
                  )}
                </td>
                <td className="px-4 py-3 text-brand-gray">{u.email}</td>
                <td className="px-4 py-3">
                  <span className={`badge capitalize ${ROLE_BADGE[u.role]}`}>{u.role}</span>
                </td>
                <td className="px-4 py-3 text-brand-gray">{u.manager_name ?? '—'}</td>
                <td className="px-4 py-3 text-brand-gray">
                  {u.hourly_rate != null ? `${money(u.hourly_rate, { cents: true })}/hr` : '—'}
                </td>
                <td className="px-4 py-3">
                  {u.active ? (
                    <span className="text-brand-green-dark">Active</span>
                  ) : (
                    <span className="text-brand-gray">Inactive</span>
                  )}
                  {/* Being in the schedule is its own thing: an active user
                      who isn't crew never appears in the crew week. */}
                  {!!u.active && !u.schedulable && (
                    <span
                      className="mt-0.5 block text-xs text-brand-gray"
                      title="The crew week doesn't offer this person — change it on their page"
                    >
                      Not scheduled
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-brand-gray">{shortDate(u.created_at)}</td>
                <td className="px-4 py-3 text-right text-brand-gray" aria-hidden="true">
                  ›
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
