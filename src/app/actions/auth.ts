'use server';

import { redirect } from 'next/navigation';
import {
  authenticate,
  createSession,
  destroyAllSessions,
  destroySession,
  getCurrentUser,
  touchSession,
} from '@/lib/auth';
import { requestPasswordReset, resetPasswordWithToken } from '@/lib/password-reset';
import { sendPasswordResetEmail } from '@/lib/email/send';
import { appOrigin } from '@/lib/app-origin';
import { clear, clientIp, hit, isLimited, LIMITS, retryText } from '@/lib/rate-limit';
import { recordAudit } from '@/lib/audit';

export interface LoginState {
  error?: string;
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  if (!email || !password) {
    return { error: 'Enter your email and password.' };
  }

  // Two limits: one on the address trying, one on the account being tried.
  // The first stops a single machine guessing across every account; the
  // second stops a crowd of machines guessing at one.
  const ip = await clientIp();
  const acctKey = `login:acct:${email.toLowerCase()}`;
  const byIp = hit(`login:ip:${ip}`, LIMITS.loginPerIp);
  if (!byIp.ok) {
    void recordAudit({ kind: 'login_locked', email, ip, detail: { scope: 'ip' } });
    return { error: `Too many sign-in attempts. ${retryText(byIp.retryAfterSec)}` };
  }
  const byAcct = isLimited(acctKey, LIMITS.loginPerAccount);
  if (!byAcct.ok) {
    void recordAudit({ kind: 'login_locked', email, ip, detail: { scope: 'account' } });
    return {
      error: `Too many failed sign-ins for this account. ${retryText(byAcct.retryAfterSec)}`,
    };
  }

  const user = await authenticate(email, password);
  if (!user) {
    hit(acctKey, LIMITS.loginPerAccount);
    void recordAudit({ kind: 'login_failed', email, ip });
    return { error: 'Incorrect email or password.' };
  }
  clear(acctKey);
  await createSession(user.id);
  void recordAudit({ kind: 'login_ok', actorId: user.id, email: user.email, ip });
  // Employees only have the time clock, so land them there directly.
  redirect(user.role === 'employee' ? '/time' : '/dashboard');
}

export async function logoutAction(): Promise<void> {
  const me = await getCurrentUser();
  await destroySession();
  if (me) void recordAudit({ kind: 'logout', actorId: me.id, email: me.email, ip: await clientIp() });
  redirect('/login');
}

/**
 * Sign out of every device at once: every session this account has is ended,
 * this one included. For a phone that went missing, or a shared computer
 * somebody forgot to sign out of.
 */
export async function logoutEverywhereAction(): Promise<void> {
  const me = await getCurrentUser();
  if (me) {
    await destroyAllSessions(me.id);
    void recordAudit({ kind: 'logout_everywhere', actorId: me.id, email: me.email, ip: await clientIp() });
  } else {
    await destroySession();
  }
  redirect('/login');
}

/**
 * End the session without going anywhere: the browser's idle tracker (see
 * components/IdleTimeout.tsx) calls this and then loads the login screen
 * itself, with a note saying why when the sign-out was the timer's doing. A
 * full page load there, rather than a redirect from here, is deliberate: it
 * drops every timer and bit of client state the signed-in page was holding.
 */
export async function endSessionAction(reason: 'idle' | 'chosen' = 'chosen'): Promise<void> {
  const me = await getCurrentUser();
  await destroySession();
  if (me) {
    void recordAudit({
      kind: reason === 'idle' ? 'logout_idle' : 'logout',
      actorId: me.id,
      email: me.email,
      ip: await clientIp(),
    });
  }
}

/**
 * The browser's idle tracker reporting that the person is still here. Keeps
 * the server's idle check (lib/auth.ts getCurrentUser) in step with what the
 * browser can see. Nothing to return: a missing or dead session is simply not
 * touched, and the next page load sends them to the login screen.
 */
export async function touchSessionAction(): Promise<void> {
  await touchSession();
}

/* ------------------------------------------------------- Password reset */

export interface ForgotPasswordState {
  error?: string;
  sent?: boolean;
}

/**
 * Request a password-reset link. Always reports success to the user (whether or
 * not the address is registered) so this endpoint can't be used to enumerate
 * accounts. The email is sent best-effort — a delivery/config failure is logged
 * but not surfaced.
 */
export async function forgotPasswordAction(
  _prev: ForgotPasswordState,
  formData: FormData
): Promise<ForgotPasswordState> {
  const email = String(formData.get('email') ?? '').trim();
  if (!email) return { error: 'Enter your email address.' };

  // Over the limit looks exactly like success from outside — the point of
  // this form is to say nothing about which addresses exist — but no email
  // goes out, so nobody's inbox can be flooded from here.
  const ip = await clientIp();
  const byIp = hit(`forgot:ip:${ip}`, LIMITS.forgotPerIp);
  const byAcct = hit(`forgot:acct:${email.toLowerCase()}`, LIMITS.forgotPerAccount);
  if (!byIp.ok || !byAcct.ok) {
    void recordAudit({
      kind: 'password_reset_refused',
      email,
      ip,
      detail: { reason: 'rate_limited', scope: byIp.ok ? 'account' : 'ip' },
    });
    return { sent: true };
  }

  try {
    const req = await requestPasswordReset(email);
    void recordAudit({ kind: 'password_reset_requested', email, ip, targetId: req?.user.id ?? null });
    if (req) {
      const origin = await appOrigin();
      const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(req.token)}`;
      const firstName = (req.user.name || '').trim().split(/\s+/)[0] || '';
      const result = await sendPasswordResetEmail(req.user.email, firstName, resetUrl);
      if (result.status !== 'sent') {
        console.warn(`[auth] password reset email not sent: ${result.reason ?? 'unknown'}`);
      }
    }
  } catch (err) {
    // Never reveal internal state to the requester; log for operators.
    console.error('[auth] forgotPasswordAction failed:', err);
  }

  return { sent: true };
}

export interface ResetPasswordState {
  error?: string;
}

/**
 * Complete a password reset from an emailed link. On success this redirects to
 * the login screen with a confirmation flag; on failure it returns an error.
 */
export async function resetPasswordAction(
  _prev: ResetPasswordState,
  formData: FormData
): Promise<ResetPasswordState> {
  const token = String(formData.get('token') ?? '');
  const password = String(formData.get('password') ?? '');
  const confirm = String(formData.get('confirm') ?? '');

  if (!password || !confirm) return { error: 'Enter and confirm your new password.' };
  if (password !== confirm) return { error: 'Passwords do not match.' };

  const ip = await clientIp();
  const byIp = hit(`reset:ip:${ip}`, LIMITS.resetPerIp);
  if (!byIp.ok) {
    void recordAudit({ kind: 'password_reset_refused', ip, detail: { reason: 'rate_limited' } });
    return { error: `Too many attempts. ${retryText(byIp.retryAfterSec)}` };
  }

  const result = await resetPasswordWithToken(token, password);
  if (!result.ok) {
    void recordAudit({ kind: 'password_reset_refused', ip, detail: { reason: result.error } });
    return { error: result.error };
  }
  void recordAudit({
    kind: 'password_reset_completed',
    actorId: result.userId,
    targetId: result.userId,
    email: result.email,
    ip,
  });

  redirect('/login?reset=1');
}
