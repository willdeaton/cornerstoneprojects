import { notFound, redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import {
  getUserById,
  listUsers,
  listDirectReports,
  listUserTime,
  userTimeTotals,
} from '@/lib/data';
import { listAuditEventsForUser } from '@/lib/audit';
import { payrollTimeZone } from '@/lib/payroll-week';
import { UserProfile } from './UserProfile';

export const dynamic = 'force-dynamic';

/**
 * One user's page: everything the Users list knows about them, plus their
 * time and their activity, with every account action right where the fact
 * it changes is shown.
 */
export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await getCurrentUser();
  if (!me) redirect('/login');
  if (me.role !== 'admin' && me.role !== 'manager') redirect('/dashboard');

  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const user = await getUserById(id);
  if (!user) notFound();

  const [users, reports, totals, recentTime, events] = await Promise.all([
    listUsers(),
    listDirectReports(id),
    userTimeTotals(id),
    listUserTime(id, 10),
    listAuditEventsForUser(id, 25),
  ]);

  // Manager candidates: active users with a role that can supervise others,
  // never the person themself.
  const managers = users
    .filter((u) => u.active && u.id !== id && (u.role === 'admin' || u.role === 'manager'))
    .map((u) => ({ id: u.id, name: u.name }));

  return (
    <UserProfile
      user={user}
      isSelf={user.id === me.id}
      // An admin account is admins' alone to touch; a manager sees it, and
      // that is all. The actions refuse on the server too.
      canEdit={me.role === 'admin' || user.role !== 'admin'}
      canGrantAdmin={me.role === 'admin'}
      managers={managers}
      reports={reports.map((r) => ({ id: r.id, name: r.name, role: r.role }))}
      totals={totals}
      recentTime={recentTime}
      events={events}
      timeZone={payrollTimeZone()}
    />
  );
}
