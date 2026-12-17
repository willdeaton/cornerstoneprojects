import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { listUsers } from '@/lib/data';
import { ListMemory } from '@/components/ListMemory';
import { AddUserButton } from './AddUserButton';
import { UsersTable } from './UsersTable';

export const dynamic = 'force-dynamic';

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
      {/* Remembers the scroll offset so "← Users" lands back here. */}
      <ListMemory listKey="users" />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="brand-heading text-sm text-brand-gray">Users</h2>
          <p className="text-sm text-brand-gray">
            Manage who can access the tracker, clock in, and be scheduled onto jobs. Open a
            user to see everything about them and make changes.
          </p>
        </div>
        <AddUserButton canGrantAdmin={me.role === 'admin'} managers={managerOptions} />
      </div>

      <UsersTable users={users} meId={me.id} />
    </div>
  );
}
