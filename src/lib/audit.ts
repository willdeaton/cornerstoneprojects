import 'server-only';
import { getDb } from './db';

/*
 * The audit log: who signed in, who failed to, and what was done to accounts.
 *
 * Every row answers "what happened to this account, when, by whom, from
 * where". It is append-only from the app's point of view; nothing here edits
 * or deletes a row. Written best-effort: a failed audit write is logged to
 * the console and never stops the action it was recording, because a sign-in
 * that fails over its own paperwork helps nobody.
 */

export type AuditKind =
  | 'login_ok'
  | 'login_failed'
  | 'login_locked'
  | 'logout'
  | 'logout_idle'
  | 'logout_everywhere'
  | 'password_reset_requested'
  | 'password_reset_completed'
  | 'password_reset_refused'
  | 'password_set_by_admin'
  | 'user_created'
  | 'user_deleted'
  | 'user_role_changed'
  | 'user_deactivated'
  | 'user_reactivated'
  | 'user_manager_changed'
  | 'user_rate_changed'
  | 'user_profile_changed'
  | 'upload_refused';

export interface AuditEvent {
  kind: AuditKind;
  /** Who did it (null for an anonymous visitor, e.g. a failed sign-in). */
  actorId?: number | null;
  /** Whose account it was done to, when that is somebody else. */
  targetId?: number | null;
  /** The email typed or affected, kept even when it matches no user. */
  email?: string | null;
  ip?: string | null;
  /** Anything else worth keeping: the old and new role, a filename, a reason. */
  detail?: Record<string, unknown> | null;
}

export async function recordAudit(ev: AuditEvent): Promise<void> {
  try {
    const db = await getDb();
    await db.query(
      `INSERT INTO auth_events (kind, actor_id, target_id, email, ip, detail)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        ev.kind,
        ev.actorId ?? null,
        ev.targetId ?? null,
        ev.email ? ev.email.trim().toLowerCase().slice(0, 320) : null,
        ev.ip ? ev.ip.slice(0, 64) : null,
        ev.detail ? JSON.stringify(ev.detail) : null,
      ]
    );
  } catch (err) {
    console.error('[audit] could not record event', ev.kind, err);
  }
}

export interface AuditRow {
  id: number;
  at: string;
  kind: AuditKind;
  actor_id: number | null;
  actor_name: string | null;
  target_id: number | null;
  target_name: string | null;
  email: string | null;
  ip: string | null;
  detail: Record<string, unknown> | null;
}

/** The newest events, newest first. Names are joined live, so a renamed user reads by their current name. */
export async function listAuditEvents(limit = 200): Promise<AuditRow[]> {
  const db = await getDb();
  const { rows } = await db.query(
    `SELECT e.id, e.at, e.kind, e.actor_id, a.name AS actor_name,
            e.target_id, t.name AS target_name, e.email, e.ip, e.detail
       FROM auth_events e
       LEFT JOIN users a ON a.id = e.actor_id
       LEFT JOIN users t ON t.id = e.target_id
      ORDER BY e.id DESC
      LIMIT $1`,
    [Math.min(Math.max(1, limit), 1000)]
  );
  return rows as AuditRow[];
}

/**
 * The newest events that concern one person — done by them or done to their
 * account — newest first. What the user's own page shows under Activity.
 */
export async function listAuditEventsForUser(userId: number, limit = 25): Promise<AuditRow[]> {
  const db = await getDb();
  const { rows } = await db.query(
    `SELECT e.id, e.at, e.kind, e.actor_id, a.name AS actor_name,
            e.target_id, t.name AS target_name, e.email, e.ip, e.detail
       FROM auth_events e
       LEFT JOIN users a ON a.id = e.actor_id
       LEFT JOIN users t ON t.id = e.target_id
      WHERE e.actor_id = $1 OR e.target_id = $1
      ORDER BY e.id DESC
      LIMIT $2`,
    [userId, Math.min(Math.max(1, limit), 1000)]
  );
  return rows as AuditRow[];
}
