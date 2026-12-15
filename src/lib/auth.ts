import 'server-only';
import { cookies } from 'next/headers';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getDb } from './db';
import { IDLE_TIMEOUT_MS, SERVER_IDLE_GRACE_MS } from './session-policy';

export const SESSION_COOKIE = 'cs_session';
/** Cookie holding the role an admin has chosen to preview the app as. */
export const VIEW_AS_COOKIE = 'cs_view_as';
const SESSION_DAYS = 30;
/**
 * How long a session may go without reported activity before the server
 * refuses it. The browser signs an idle user out at IDLE_TIMEOUT_MS on its
 * own; this is the backstop for a browser that was closed, lost power, or had
 * its scripts stopped, so an idle session cannot outlive the policy just
 * because nothing ran the sign-out.
 */
const IDLE_LIMIT_SECONDS = Math.round((IDLE_TIMEOUT_MS + SERVER_IDLE_GRACE_MS) / 1000);

export type Role = 'admin' | 'manager' | 'employee';

export interface User {
  id: number;
  name: string;
  email: string;
  /** Effective role used for every access check — equals `realRole` unless an
   *  admin is previewing the app as a lower-privileged role. */
  role: Role;
  active: number;
  created_at: string;
  /** The user's actual role from the database (unaffected by previewing). */
  realRole?: Role;
  /** The role an admin is currently previewing as, or null when not previewing. */
  viewingAs?: Role | null;
}

export function hashPassword(plain: string): string {
  return bcrypt.hashSync(plain, 10);
}

export function verifyPassword(plain: string, hash: string): boolean {
  return bcrypt.compareSync(plain, hash);
}

/**
 * A hash to compare against when there is no account, so a sign-in for an
 * unknown email takes as long as one for a wrong password. Without it the
 * response time says which addresses exist.
 */
const NO_SUCH_USER_HASH = bcrypt.hashSync('no-such-user', 10);

/** Validate credentials; returns the user row (without hash) or null. */
export async function authenticate(email: string, password: string): Promise<User | null> {
  const db = await getDb();
  const { rows } = await db.query('SELECT * FROM users WHERE email = $1 AND active = 1', [
    email.trim().toLowerCase(),
  ]);
  const row = rows[0] as (User & { password_hash: string }) | undefined;
  if (!row) {
    verifyPassword(password, NO_SUCH_USER_HASH);
    return null;
  }
  if (!verifyPassword(password, row.password_hash)) return null;
  const { password_hash, ...user } = row;
  return user;
}

/** Create a session row and set the cookie. */
export async function createSession(userId: number): Promise<void> {
  const db = await getDb();
  const token = randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  await db.query(
    'INSERT INTO sessions (token, user_id, expires_at, last_active_at) VALUES ($1, $2, $3, now())',
    [token, userId, expires.toISOString()]
  );
  // A sign-in is as good a moment as any to sweep out sessions that have
  // expired or gone idle: nothing can use them, and the table stays small.
  await db.query(
    `DELETE FROM sessions
      WHERE expires_at <= now()
         OR last_active_at <= now() - ($1::int * interval '1 second')`,
    [IDLE_LIMIT_SECONDS]
  );
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires,
  });
}

/**
 * Record that the signed-in person is active, so the idle check in
 * getCurrentUser keeps the session alive. Called by the browser's idle tracker
 * (not by every request) so that background refreshes nobody asked for, such
 * as the live schedule re-reading itself, do not count as somebody being here.
 */
export async function touchSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return;
  const db = await getDb();
  await db.query('UPDATE sessions SET last_active_at = now() WHERE token = $1', [token]);
}

/** End every session this user has, on every device, this one included. */
export async function destroyAllSessions(userId: number): Promise<void> {
  const db = await getDb();
  await db.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.query('DELETE FROM sessions WHERE token = $1', [token]);
    jar.delete(SESSION_COOKIE);
  }
}

/** Resolve the currently logged-in user from the session cookie, or null. */
export async function getCurrentUser(): Promise<User | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  // A session has to be both unexpired and recently used: an idle one is as
  // dead as an expired one, however much of its 30 days remain.
  const { rows } = await db.query(
    `SELECT u.id, u.name, u.email, u.role, u.active, u.created_at
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = $1
       AND s.expires_at > now()
       AND s.last_active_at > now() - ($2::int * interval '1 second')
       AND u.active = 1`,
    [token, IDLE_LIMIT_SECONDS]
  );
  const user = (rows[0] as User) ?? null;
  if (!user) return null;

  // Record the real role and default to "not previewing".
  user.realRole = user.role;
  user.viewingAs = null;

  // Only an admin may preview the app as a lower-privileged role, and only ever
  // *downgrade* to 'manager' or 'employee'. The effective `role` is
  // swapped so every existing access gate (nav, page redirects, server actions)
  // honours the preview automatically, while `realRole` keeps the true identity
  // so the admin can always switch back.
  if (user.role === 'admin') {
    const previewed = jar.get(VIEW_AS_COOKIE)?.value;
    if (previewed === 'manager' || previewed === 'employee') {
      user.viewingAs = previewed;
      user.role = previewed;
    }
  }

  return user;
}
