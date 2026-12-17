'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Role } from '@/lib/auth';
import type { UserRow, UserTimeTotals, listUserTime } from '@/lib/data';
import type { AuditRow } from '@/lib/audit';
import { AUDIT_LABEL, AUDIT_TONE, auditAccountText, auditDetailText, auditWhen } from '@/lib/audit-labels';
import { Modal } from '@/components/Modal';
import { BackToList } from '@/components/ListMemory';
import { StatCard } from '@/components/ui';
import { clockTime, hoursBetween, money, shortDate } from '@/lib/format';
import { MIN_PASSWORD_LENGTH, PASSWORD_RULE } from '@/lib/password-policy';
import {
  changeRoleAction,
  toggleActiveAction,
  resetPasswordAction,
  setUserRateAction,
  setUserSchedulableAction,
  updateUserSubscriptionsAction,
  updateUserProfileAction,
  deleteUserAction,
  setUserManagerAction,
} from '@/app/actions/users';
import { SubscriptionFields } from '../SubscriptionFields';
import { ROLE_BADGE } from '../user-badges';

type TimeRow = Awaited<ReturnType<typeof listUserTime>>[number];

type Result = { ok?: boolean; error?: string } | void | undefined;

/** A green "Saved ✓" or a red refusal, under the control that produced it. */
function Note({ note }: { note: { kind: 'ok' | 'err'; text: string } | null }) {
  if (!note) return null;
  return (
    <p
      className={`rounded-lg px-3 py-2 text-sm ${
        note.kind === 'ok' ? 'bg-brand-green/15 text-brand-green-dark' : 'bg-red-50 text-red-700'
      }`}
    >
      {note.text}
    </p>
  );
}

function Card({ title, children, hint }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card">
      <div className="border-b border-surface-line px-5 py-3">
        <h2 className="brand-heading text-sm text-brand-ink">{title}</h2>
        {hint && <p className="mt-0.5 text-xs text-brand-gray">{hint}</p>}
      </div>
      <div className="space-y-4 p-5">{children}</div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="label">{label}</p>
      <div className="text-sm text-brand-ink">{children}</div>
    </div>
  );
}

function hours(n: number): string {
  return `${(Math.round(n * 10) / 10).toLocaleString('en-US')} h`;
}

/** Net hours for one entry: the span less its breaks, blank while still clocked in. */
function entryHours(t: TimeRow): string {
  if (!t.clock_out) return '—';
  const net = hoursBetween(t.clock_in, t.clock_out) - (Number(t.break_minutes) || 0) / 60;
  return hours(Math.max(0, net));
}

/**
 * One user, in full. Each card shows a fact about the account and holds the
 * control that changes it, so nothing about a person lives behind a menu.
 *
 * `canEdit` is false when a manager is looking at an admin: the facts show,
 * the controls don't, and the server refuses anyway.
 */
export function UserProfile({
  user,
  isSelf,
  canEdit,
  canGrantAdmin,
  managers,
  reports,
  totals,
  recentTime,
  events,
  timeZone,
}: {
  user: UserRow;
  isSelf: boolean;
  canEdit: boolean;
  canGrantAdmin: boolean;
  managers: { id: number; name: string }[];
  reports: { id: number; name: string; role: string }[];
  totals: UserTimeTotals;
  recentTime: TimeRow[];
  events: AuditRow[];
  timeZone: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  // Account
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [profileNote, setProfileNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [roleNote, setRoleNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [statusNote, setStatusNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  // Reporting
  const [mgrId, setMgrId] = useState(user.manager_id != null ? String(user.manager_id) : '');
  const [mgrNote, setMgrNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  // Pay & scheduling
  const [rate, setRate] = useState(user.hourly_rate != null ? String(user.hourly_rate) : '');
  const [rateNote, setRateNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [schedNote, setSchedNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  // Email
  const [subsNote, setSubsNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  // Delete
  const [delOpen, setDelOpen] = useState(false);
  const [delMsg, setDelMsg] = useState<string | null>(null);

  const roles: Role[] = canGrantAdmin ? ['employee', 'manager', 'admin'] : ['employee', 'manager'];
  const profileDirty = name.trim() !== user.name || email.trim().toLowerCase() !== user.email;

  /** Run an action, note its outcome where the control is, and re-read the page. */
  function run(
    fn: () => Promise<Result>,
    setNote: (n: { kind: 'ok' | 'err'; text: string } | null) => void,
    okText = 'Saved ✓'
  ) {
    setNote(null);
    start(async () => {
      const res = await fn();
      if (res && typeof res === 'object' && res.ok === false) {
        setNote({ kind: 'err', text: res.error ?? 'That change was not allowed.' });
        return;
      }
      setNote({ kind: 'ok', text: okText });
      router.refresh();
    });
  }

  function submitPw() {
    start(async () => {
      const res = await resetPasswordAction(user.id, pw);
      if (res && !res.ok) {
        setPwMsg(res.error ?? 'Could not reset password.');
      } else {
        setPwOpen(false);
        setPw('');
        setPwMsg(null);
        setStatusNote({ kind: 'ok', text: 'Password set. They are signed out everywhere.' });
        router.refresh();
      }
    });
  }

  function submitDelete() {
    start(async () => {
      const res = await deleteUserAction(user.id);
      if (res && !res.ok) {
        setDelMsg(res.error ?? 'Could not delete user.');
      } else {
        router.push('/settings/users');
      }
    });
  }

  const summary = [
    user.email,
    `added ${shortDate(user.created_at)}`,
    user.manager_name ? `reports to ${user.manager_name}` : 'reports to no one',
  ].join(' · ');

  return (
    <div>
      <div className="mb-4">
        <BackToList
          listKey="users"
          fallback="/settings/users"
          className="text-sm font-medium text-brand-gray hover:text-brand-ink"
        >
          ← Users
        </BackToList>
      </div>

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="brand-heading truncate text-2xl text-brand-ink sm:text-3xl">{user.name}</h1>
            {isSelf && <span className="text-sm text-brand-gray">(you)</span>}
          </div>
          <p className="mt-1 text-sm text-brand-gray">{summary}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className={`badge capitalize ${ROLE_BADGE[user.role]}`}>{user.role}</span>
            {user.active ? (
              <span className="badge bg-brand-green/15 text-brand-green-dark">Active</span>
            ) : (
              <span className="badge bg-black/[0.06] text-brand-gray">Inactive</span>
            )}
            {!!user.active && !user.schedulable && (
              <span className="badge bg-black/[0.04] text-brand-gray">Not scheduled</span>
            )}
          </div>
        </div>
        {!canEdit && (
          <p className="shrink-0 rounded-lg bg-black/[0.04] px-3 py-2 text-xs text-brand-gray">
            Only an admin can change an admin account.
          </p>
        )}
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Last 7 days" value={hours(totals.last7)} accent="green" hint="net hours" />
        <StatCard label="Last 30 days" value={hours(totals.last30)} hint="net hours" />
        <StatCard label="Time entries" value={totals.entries.toLocaleString('en-US')} hint="all time" />
        <StatCard
          label="Last clocked in"
          value={totals.last_clock_in ? shortDate(totals.last_clock_in, timeZone) : '—'}
          hint={totals.last_clock_in ? clockTime(totals.last_clock_in, timeZone) : 'never'}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* ------------------------------------------------------ Account */}
        <Card title="Account" hint="Who they are and how they sign in.">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="user-name">
                Full name
              </label>
              <input
                id="user-name"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!canEdit || pending}
              />
            </div>
            <div>
              <label className="label" htmlFor="user-email">
                Login email
              </label>
              <input
                id="user-email"
                type="email"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={!canEdit || pending}
              />
            </div>
          </div>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                className="btn-primary"
                disabled={!profileDirty || pending || !name.trim() || !email.trim()}
                onClick={() => run(() => updateUserProfileAction(user.id, { name, email }), setProfileNote)}
              >
                Save name &amp; email
              </button>
              <button className="btn-secondary" onClick={() => setPwOpen(true)} disabled={pending}>
                Reset password
              </button>
            </div>
          )}
          <Note note={profileNote} />

          <div className="grid grid-cols-1 gap-3 border-t border-surface-line pt-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="user-role">
                Role
              </label>
              {canEdit ? (
                <select
                  id="user-role"
                  className="input capitalize"
                  value={user.role}
                  disabled={pending}
                  onChange={(e) => run(() => changeRoleAction(user.id, e.target.value as Role), setRoleNote, 'Role updated ✓')}
                >
                  {/* An admin a manager is looking at never gets here; an admin's
                      own role still lists so it reads right. */}
                  {(roles.includes(user.role) ? roles : [...roles, user.role]).map((r) => (
                    <option key={r} value={r} className="capitalize">
                      {r}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-sm capitalize text-brand-ink">{user.role}</p>
              )}
              <p className="mt-1 text-xs text-brand-gray">
                An employee gets the time clock and their own schedule, nothing else.
              </p>
              <div className="mt-2">
                <Note note={roleNote} />
              </div>
            </div>
            <div>
              <p className="label">Access</p>
              <p className="text-sm text-brand-ink">
                {user.active ? 'Active — can sign in.' : 'Inactive — cannot sign in; history kept.'}
              </p>
              {canEdit && !isSelf && (
                <div className="mt-2">
                  {user.active ? (
                    <button
                      className="btn-danger"
                      disabled={pending}
                      onClick={() => run(() => toggleActiveAction(user.id, false), setStatusNote, 'Deactivated.')}
                    >
                      Deactivate
                    </button>
                  ) : (
                    <button
                      className="btn-primary"
                      disabled={pending}
                      onClick={() => run(() => toggleActiveAction(user.id, true), setStatusNote, 'Reactivated.')}
                    >
                      Reactivate
                    </button>
                  )}
                </div>
              )}
              {isSelf && <p className="mt-1 text-xs text-brand-gray">You can&apos;t deactivate your own account.</p>}
              <div className="mt-2">
                <Note note={statusNote} />
              </div>
            </div>
          </div>
        </Card>

        {/* ---------------------------------------------------- Reporting */}
        <Card title="Reporting" hint="Who they report to, and who reports to them. Drives the weekly time approvals.">
          <div>
            <label className="label" htmlFor="user-manager">
              Manager
            </label>
            {canEdit ? (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  id="user-manager"
                  className="input sm:max-w-xs"
                  value={mgrId}
                  disabled={pending}
                  onChange={(e) => setMgrId(e.target.value)}
                >
                  <option value="">— No manager —</option>
                  {/* Current manager who is no longer an eligible candidate
                      (deactivated or demoted) — shown so the select reflects
                      reality; picking someone else or "No manager" clears them. */}
                  {user.manager_id != null && !managers.some((m) => m.id === user.manager_id) && (
                    <option value={user.manager_id}>{user.manager_name ?? 'Unknown'} (current)</option>
                  )}
                  {managers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <button
                  className="btn-primary"
                  disabled={pending || mgrId === (user.manager_id != null ? String(user.manager_id) : '')}
                  onClick={() => run(() => setUserManagerAction(user.id, mgrId ? Number(mgrId) : null), setMgrNote)}
                >
                  Save
                </button>
              </div>
            ) : (
              <p className="text-sm text-brand-ink">{user.manager_name ?? '—'}</p>
            )}
            <div className="mt-2">
              <Note note={mgrNote} />
            </div>
          </div>
          <div className="border-t border-surface-line pt-4">
            <p className="label">Direct reports</p>
            {reports.length === 0 ? (
              <p className="text-sm text-brand-gray">Nobody reports to {user.name.split(/\s+/)[0]}.</p>
            ) : (
              <ul className="divide-y divide-surface-line">
                {reports.map((r) => (
                  <li key={r.id} className="flex items-center justify-between py-2 text-sm">
                    <Link href={`/settings/users/${r.id}`} className="font-medium text-brand-ink hover:underline">
                      {r.name}
                    </Link>
                    <span className={`badge capitalize ${ROLE_BADGE[r.role]}`}>{r.role}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        {/* ---------------------------------------------- Pay & scheduling */}
        <Card title="Pay & scheduling">
          <div>
            <label className="label" htmlFor="user-rate">
              Hourly rate ($/hr)
            </label>
            {canEdit ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="user-rate"
                  className="input sm:max-w-[10rem]"
                  inputMode="decimal"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  placeholder="e.g. 22.50"
                  disabled={pending}
                />
                <button
                  className="btn-primary"
                  disabled={pending || rate === (user.hourly_rate != null ? String(user.hourly_rate) : '')}
                  onClick={() => run(() => setUserRateAction(user.id, rate), setRateNote)}
                >
                  Save rate
                </button>
              </div>
            ) : (
              <p className="text-sm text-brand-ink">
                {user.hourly_rate != null ? `${money(user.hourly_rate, { cents: true })}/hr` : '—'}
              </p>
            )}
            <p className="mt-1 text-xs text-brand-gray">
              Used to calculate the weekly check amount on Timesheets (net hours × rate). Leave
              blank to clear the rate.
            </p>
            <div className="mt-2">
              <Note note={rateNote} />
            </div>
          </div>
          <div className="border-t border-surface-line pt-4">
            <p className="label">Scheduling</p>
            <p className="text-sm text-brand-ink">
              {user.schedulable
                ? 'In the crew week — the schedule offers to book them.'
                : 'Not in the crew week — the schedule never offers them.'}
            </p>
            <p className="mt-1 text-xs text-brand-gray">
              Separate from access: somebody can use the tracker and clock in without ever being
              crew the schedule books. Days they are already booked on stay booked.
            </p>
            {canEdit && (
              <div className="mt-2">
                {user.schedulable ? (
                  <button
                    className="btn-secondary"
                    disabled={pending}
                    onClick={() => run(() => setUserSchedulableAction(user.id, false), setSchedNote, 'Removed from scheduling.')}
                  >
                    Remove from scheduling
                  </button>
                ) : (
                  <button
                    className="btn-primary"
                    disabled={pending}
                    onClick={() => run(() => setUserSchedulableAction(user.id, true), setSchedNote, 'Back in the crew week.')}
                  >
                    Add back to scheduling
                  </button>
                )}
              </div>
            )}
            <div className="mt-2">
              <Note note={schedNote} />
            </div>
          </div>
        </Card>

        {/* -------------------------------------------- Email & notifications */}
        <Card title="Email & notifications" hint="Where their emails go, and which ones they get.">
          {canEdit ? (
            <form
              action={(fd) => {
                setSubsNote(null);
                start(async () => {
                  const res = await updateUserSubscriptionsAction({}, fd);
                  if (res.error) {
                    setSubsNote({ kind: 'err', text: res.error });
                    return;
                  }
                  setSubsNote({ kind: 'ok', text: 'Saved ✓' });
                  router.refresh();
                });
              }}
              className="space-y-4"
            >
              <input type="hidden" name="id" value={user.id} />
              <SubscriptionFields
                defaults={{
                  personal_email: user.personal_email,
                  work_email: user.work_email,
                  receives_new_project_emails: user.receives_new_project_emails,
                  receives_completion_emails: user.receives_completion_emails,
                  receives_monthly_backup_emails: user.receives_monthly_backup_emails,
                }}
              />
              <div className="flex items-center gap-3">
                <button type="submit" className="btn-primary" disabled={pending}>
                  Save email settings
                </button>
                <Note note={subsNote} />
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              <Field label="Personal email">{user.personal_email ?? '—'}</Field>
              <Field label="Work email">{user.work_email ?? '—'}</Field>
              <Field label="Subscriptions">
                {[
                  user.receives_new_project_emails && 'Sold work',
                  user.receives_completion_emails && 'Completed jobs',
                  user.receives_monthly_backup_emails && 'Monthly backup',
                ]
                  .filter(Boolean)
                  .join(', ') || 'None'}
              </Field>
            </div>
          )}
        </Card>
      </div>

      {/* ----------------------------------------------------------- Time */}
      <section className="card mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-line px-5 py-3">
          <div>
            <h2 className="brand-heading text-sm text-brand-ink">Recent time</h2>
            <p className="mt-0.5 text-xs text-brand-gray">The last {recentTime.length} clock-ins.</p>
          </div>
          <Link href="/timesheets" className="text-sm font-medium text-brand-green-dark hover:underline">
            Timesheets →
          </Link>
        </div>
        {recentTime.length === 0 ? (
          <p className="px-5 py-6 text-sm text-brand-gray">No time clocked yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-black/5 text-left text-xs uppercase tracking-wide text-brand-gray">
                  <th className="px-5 py-2.5 font-semibold">Day</th>
                  <th className="px-4 py-2.5 font-semibold">Job</th>
                  <th className="px-4 py-2.5 font-semibold">In</th>
                  <th className="px-4 py-2.5 font-semibold">Out</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Net</th>
                  <th className="px-4 py-2.5 font-semibold">Paid</th>
                </tr>
              </thead>
              <tbody>
                {recentTime.map((t) => (
                  <tr key={t.id} className="border-b border-black/5 last:border-0">
                    <td className="whitespace-nowrap px-5 py-2.5 text-brand-gray">{shortDate(t.clock_in, timeZone)}</td>
                    <td className="px-4 py-2.5 text-brand-ink">
                      {t.project_id ? (
                        <Link href={`/projects/${t.project_id}`} className="hover:underline">
                          {t.project_name ?? `#${t.project_id}`}
                        </Link>
                      ) : (
                        '—'
                      )}
                      {t.customer && <span className="block text-xs text-brand-gray">{t.customer}</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-brand-gray">{clockTime(t.clock_in, timeZone)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-brand-gray">
                      {t.clock_out ? clockTime(t.clock_out, timeZone) : <span className="text-brand-green-dark">on the clock</span>}
                    </td>
                    <td className="tnum whitespace-nowrap px-4 py-2.5 text-right text-brand-ink">{entryHours(t)}</td>
                    <td className="px-4 py-2.5 text-brand-gray">{t.paid ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ------------------------------------------------------- Activity */}
      <section className="card mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-line px-5 py-3">
          <div>
            <h2 className="brand-heading text-sm text-brand-ink">Activity</h2>
            <p className="mt-0.5 text-xs text-brand-gray">
              Sign-ins and every change to this account, newest first.
            </p>
          </div>
          <Link href="/settings/activity" className="text-sm font-medium text-brand-green-dark hover:underline">
            Full activity log →
          </Link>
        </div>
        {events.length === 0 ? (
          <p className="px-5 py-6 text-sm text-brand-gray">Nothing recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-black/5 text-left text-xs uppercase tracking-wide text-brand-gray">
                  <th className="px-5 py-2.5 font-semibold">When</th>
                  <th className="px-4 py-2.5 font-semibold">Event</th>
                  <th className="px-4 py-2.5 font-semibold">Who</th>
                  <th className="px-4 py-2.5 font-semibold">Account</th>
                  <th className="px-4 py-2.5 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id} className="border-b border-black/5 last:border-0">
                    <td className="whitespace-nowrap px-5 py-2.5 text-brand-gray">{auditWhen(e.at, timeZone)}</td>
                    <td className="px-4 py-2.5">
                      <span className={`badge ${AUDIT_TONE[e.kind] ?? 'bg-black/[0.04] text-brand-ink'}`}>
                        {AUDIT_LABEL[e.kind] ?? e.kind}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-brand-ink">
                      {e.actor_name ?? (e.actor_id ? `#${e.actor_id}` : (e.email ?? '—'))}
                    </td>
                    <td className="px-4 py-2.5 text-brand-gray">{auditAccountText(e)}</td>
                    <td className="px-4 py-2.5 text-brand-gray">{auditDetailText(e)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ---------------------------------------------------- Danger zone */}
      {canEdit && !isSelf && (
        <section className="card mt-6 border-red-200">
          <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="brand-heading text-sm text-red-800">Delete user</h2>
              <p className="mt-0.5 text-xs text-brand-gray">
                Removes {user.name} and all of their time entries for good. To keep their history,
                deactivate them instead.
              </p>
            </div>
            <button
              className="btn-danger shrink-0"
              disabled={pending}
              onClick={() => {
                setDelMsg(null);
                setDelOpen(true);
              }}
            >
              Delete user
            </button>
          </div>
        </section>
      )}

      <Modal open={pwOpen} onClose={() => setPwOpen(false)} title={`Reset password — ${user.name}`}>
        <div className="space-y-4">
          <div>
            <label className="label">New Password</label>
            <input
              className="input"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              placeholder={`min ${MIN_PASSWORD_LENGTH} characters`}
              minLength={MIN_PASSWORD_LENGTH}
              autoFocus
            />
          </div>
          <p className="text-xs text-brand-gray">
            {PASSWORD_RULE} Nothing common or based on their email. The user will be signed out of
            any active sessions and must use the new password.
          </p>
          {pwMsg && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{pwMsg}</p>}
          <div className="flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setPwOpen(false)}>
              Cancel
            </button>
            <button className="btn-primary" onClick={submitPw} disabled={pending || pw.length < MIN_PASSWORD_LENGTH}>
              {pending ? 'Saving…' : 'Set Password'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={delOpen} onClose={() => setDelOpen(false)} title={`Delete user — ${user.name}`}>
        <div className="space-y-4">
          <p className="text-sm text-brand-ink">
            This permanently removes <span className="font-semibold">{user.name}</span> and all of
            their time entries. This cannot be undone.
          </p>
          <p className="text-xs text-brand-gray">
            To keep their history for reporting, use <span className="font-semibold">Deactivate</span>{' '}
            instead — that blocks access while preserving past clock-ins.
          </p>
          {delMsg && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{delMsg}</p>}
          <div className="flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setDelOpen(false)}>
              Cancel
            </button>
            <button
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              onClick={submitDelete}
              disabled={pending}
            >
              {pending ? 'Deleting…' : 'Delete User'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
