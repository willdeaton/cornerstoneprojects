import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { listAuditEvents, type AuditKind, type AuditRow } from '@/lib/audit';
import { payrollTimeZone } from '@/lib/payroll-week';

export const dynamic = 'force-dynamic';

/*
 * The activity log: sign-ins, failed sign-ins, lockouts, password resets and
 * every change made to an account. Read-only, newest first. Who gets to read
 * it is the same line as the rest of Settings: admins and managers.
 */

const LABEL: Record<AuditKind, string> = {
  login_ok: 'Signed in',
  login_failed: 'Failed sign-in',
  login_locked: 'Sign-in blocked (too many attempts)',
  logout: 'Signed out',
  logout_idle: 'Signed out (inactive)',
  logout_everywhere: 'Signed out of all devices',
  password_reset_requested: 'Password reset requested',
  password_reset_completed: 'Password reset by email link',
  password_reset_refused: 'Password reset refused',
  password_set_by_admin: 'Password set by an admin/manager',
  user_created: 'User added',
  user_deleted: 'User deleted',
  user_role_changed: 'Role changed',
  user_deactivated: 'User deactivated',
  user_reactivated: 'User reactivated',
  user_manager_changed: 'Manager changed',
  user_rate_changed: 'Hourly rate changed',
  upload_refused: 'Upload refused (file type)',
};

/** Events worth a second look get a colour; the rest stay quiet. */
const TONE: Partial<Record<AuditKind, string>> = {
  login_failed: 'bg-amber-50 text-amber-900',
  login_locked: 'bg-red-50 text-red-800',
  password_reset_refused: 'bg-amber-50 text-amber-900',
  upload_refused: 'bg-amber-50 text-amber-900',
  user_deleted: 'bg-red-50 text-red-800',
  user_role_changed: 'bg-blue-50 text-blue-800',
  password_set_by_admin: 'bg-blue-50 text-blue-800',
};

/** In the company's own time zone: this renders on a server whose clock is UTC. */
function when(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleString('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** Whose account the event was about, when that is somebody other than the actor. */
function accountText(e: AuditRow): string {
  if (e.target_id && e.target_id !== e.actor_id) return e.target_name ?? `#${e.target_id}`;
  return '—';
}

function detailText(e: AuditRow): string {
  const d = e.detail ?? {};
  switch (e.kind) {
    case 'user_role_changed':
      return `${String(d.from ?? '?')} → ${String(d.to ?? '?')}`;
    case 'user_created':
      return d.role ? `as ${String(d.role)}` : '';
    case 'user_rate_changed':
      return d.rate == null ? 'rate cleared' : `$${Number(d.rate).toFixed(2)}/hr`;
    case 'user_manager_changed':
      return d.manager_id == null ? 'no manager' : `manager #${String(d.manager_id)}`;
    case 'login_locked':
      return d.scope === 'ip' ? 'by address' : 'for this account';
    case 'password_reset_refused':
      return String(d.reason ?? '');
    case 'upload_refused':
      return [d.filename, d.claimed ? `(said it was ${String(d.claimed)})` : ''].filter(Boolean).join(' ');
    default:
      return '';
  }
}

export default async function ActivityPage() {
  const me = await getCurrentUser();
  if (!me) redirect('/login');
  if (me.role !== 'admin' && me.role !== 'manager') redirect('/dashboard');

  const events = await listAuditEvents(300);
  const timeZone = payrollTimeZone();

  return (
    <div>
      <div className="mb-4">
        <h2 className="brand-heading text-sm text-brand-gray">Activity log</h2>
        <p className="text-sm text-brand-gray">
          Sign-ins, failed attempts, lockouts, password resets and every change to an account. The
          latest {events.length} events, newest first.
        </p>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-black/5 text-left text-xs uppercase tracking-wide text-brand-gray">
                <th className="px-4 py-3 font-semibold">When</th>
                <th className="px-4 py-3 font-semibold">Event</th>
                <th className="px-4 py-3 font-semibold">Who</th>
                <th className="px-4 py-3 font-semibold">Account</th>
                <th className="px-4 py-3 font-semibold">Details</th>
                <th className="px-4 py-3 font-semibold">From</th>
              </tr>
            </thead>
            <tbody>
              {events.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-brand-gray">
                    Nothing recorded yet.
                  </td>
                </tr>
              )}
              {events.map((e) => (
                <tr key={e.id} className="border-b border-black/5 last:border-0">
                  <td className="whitespace-nowrap px-4 py-2.5 text-brand-gray">{when(e.at, timeZone)}</td>
                  <td className="px-4 py-2.5">
                    <span className={`badge ${TONE[e.kind] ?? 'bg-black/[0.04] text-brand-ink'}`}>
                      {LABEL[e.kind] ?? e.kind}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-brand-ink">
                    {e.actor_name ?? (e.actor_id ? `#${e.actor_id}` : e.email ?? '—')}
                  </td>
                  <td className="px-4 py-2.5 text-brand-gray">{accountText(e)}</td>
                  <td className="px-4 py-2.5 text-brand-gray">{detailText(e)}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-brand-gray">
                    {e.ip ?? '—'}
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
