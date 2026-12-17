import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { listAuditEvents } from '@/lib/audit';
import {
  AUDIT_LABEL,
  AUDIT_TONE,
  auditAccountText,
  auditDetailText,
  auditWhen,
} from '@/lib/audit-labels';
import { payrollTimeZone } from '@/lib/payroll-week';

export const dynamic = 'force-dynamic';

/*
 * The activity log: sign-ins, failed sign-ins, lockouts, password resets and
 * every change made to an account. Read-only, newest first. Who gets to read
 * it is the same line as the rest of Settings: admins and managers.
 */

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
                  <td className="whitespace-nowrap px-4 py-2.5 text-brand-gray">{auditWhen(e.at, timeZone)}</td>
                  <td className="px-4 py-2.5">
                    <span className={`badge ${AUDIT_TONE[e.kind] ?? 'bg-black/[0.04] text-brand-ink'}`}>
                      {AUDIT_LABEL[e.kind] ?? e.kind}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-brand-ink">
                    {e.actor_name ?? (e.actor_id ? `#${e.actor_id}` : e.email ?? '—')}
                  </td>
                  <td className="px-4 py-2.5 text-brand-gray">{auditAccountText(e)}</td>
                  <td className="px-4 py-2.5 text-brand-gray">{auditDetailText(e)}</td>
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
