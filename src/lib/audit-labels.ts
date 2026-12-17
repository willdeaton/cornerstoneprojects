/**
 * How audit events read on screen — the Activity Log and a user's own page
 * share these so an event is named the same wherever it shows. Pure strings:
 * no server-only import, so a client component may use them too.
 */
import type { AuditKind, AuditRow } from './audit';

export const AUDIT_LABEL: Record<AuditKind, string> = {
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
  user_profile_changed: 'Name or email changed',
  upload_refused: 'Upload refused (file type)',
};

/** Events worth a second look get a colour; the rest stay quiet. */
export const AUDIT_TONE: Partial<Record<AuditKind, string>> = {
  login_failed: 'bg-amber-50 text-amber-900',
  login_locked: 'bg-red-50 text-red-800',
  password_reset_refused: 'bg-amber-50 text-amber-900',
  upload_refused: 'bg-amber-50 text-amber-900',
  user_deleted: 'bg-red-50 text-red-800',
  user_role_changed: 'bg-blue-50 text-blue-800',
  password_set_by_admin: 'bg-blue-50 text-blue-800',
};

/** In the company's own time zone: this renders on a server whose clock is UTC. */
export function auditWhen(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleString('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** Whose account the event was about, when that is somebody other than the actor. */
export function auditAccountText(e: AuditRow): string {
  if (e.target_id && e.target_id !== e.actor_id) return e.target_name ?? `#${e.target_id}`;
  return '—';
}

export function auditDetailText(e: AuditRow): string {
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
    case 'user_profile_changed':
      return [d.name ? `renamed to ${String(d.name)}` : '', d.email ? `email now ${String(d.email)}` : '']
        .filter(Boolean)
        .join(', ');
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

