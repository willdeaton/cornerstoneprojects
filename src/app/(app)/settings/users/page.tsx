import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { listUsers } from '@/lib/data';
import { shortDate, money } from '@/lib/format';
import { AddUserButton } from './AddUserButton';
import { UserRowActions } from './UserRowActions';

export const dynamic = 'force-dynamic';

const ROLE_BADGE: Record<string, string> = {
  admin: 'bg-brand-green/20 text-brand-green-dark',
  manager: 'bg-blue-100 text-blue-800',
  employee: 'bg-purple-100 text-purple-800',
};

export default async function UsersPage() {
  const me = await getCurrentUser();
  if (!me) redirect('/login');
  if (me.role !== 'admin' && me.role !== 'manager') redirect('/dashboard');

  const users = await listUsers();

  // Manager candidates: active users with a role that can supervise others.
  const managerOptions = users
    .filter((u) => u.active && (u.role === 'admin' || u.role === 'manager'))
    .map((u) => ({ id: u.id, name: u.name }));

  return (
    <div>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="brand-heading text-sm text-brand-gray">Users</h2>
          <p className="text-sm text-brand-gray">
            Manage who can access the tracker, clock in, and be scheduled onto jobs.
          </p>
        </div>
        <AddUserButton canGrantAdmin={me.role === 'admin'} managers={managerOptions} />
      </div>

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
                <tr key={u.id} className="border-b border-black/5 last:border-0">
                  <td className="px-4 py-3 font-semibold text-brand-ink">
                    {u.name}
                    {u.id === me.id && <span className="ml-2 text-xs font-normal text-brand-gray">(you)</span>}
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
                    {u.active && !u.schedulable && (
                      <span
                        className="mt-0.5 block text-xs text-brand-gray"
                        title="The crew week doesn't offer this person — change it from the row menu"
                      >
                        Not scheduled
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-brand-gray">{shortDate(u.created_at)}</td>
                  <td className="px-4 py-3 text-right">
                    {/* An admin account is admins' alone to touch; a manager
                        sees it listed, and that is all. The actions refuse
                        on the server too — this just keeps the menu honest. */}
                    {me.role === 'admin' || u.role !== 'admin' ? (
                      <UserRowActions
                        user={u}
                        isSelf={u.id === me.id}
                        canGrantAdmin={me.role === 'admin'}
                        managers={managerOptions}
                      />
                    ) : (
                      <span className="text-xs text-brand-gray" title="Only an admin can change an admin account">
                        Admin only
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
