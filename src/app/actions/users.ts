'use server';

import { revalidatePath } from 'next/cache';
import { announceScheduleChange } from '@/lib/schedule-live';
import { redirect } from 'next/navigation';
import { getCurrentUser, hashPassword, type User } from '@/lib/auth';
import type { Role } from '@/lib/auth';
import { sendWelcomeEmail } from '@/lib/email/send';
import { appOrigin } from '@/lib/app-origin';
import { checkPassword } from '@/lib/password-policy';
import { recordAudit } from '@/lib/audit';
import { clientIp } from '@/lib/rate-limit';
import {
  createUserRow,
  updateUserEmailFields,
  updateUserProfile,
  emailExists,
  emailTakenByOther,
  getUserById,
  setUserRole,
  setUserActive,
  setUserPassword,
  setUserRate,
  setUserSchedulable,
  deleteUser,
  countAdmins,
  getUserRole,
  setUserManager,
  getUserManagerInfo,
  managerChainContains,
  USER_EMAIL_FLAGS,
} from '@/lib/data';

const ROLES: Role[] = ['admin', 'manager', 'employee'];

/** Pull the per-user email fields + subscription flags out of a form payload.
 *  Checkbox names map 1:1 to the DB boolean column names. */
function readEmailFields(formData: FormData) {
  const flags = Object.fromEntries(
    USER_EMAIL_FLAGS.map((f) => [f, formData.get(f) != null])
  ) as Record<(typeof USER_EMAIL_FLAGS)[number], boolean>;
  return {
    personal_email: String(formData.get('personal_email') ?? '').trim() || null,
    work_email: String(formData.get('work_email') ?? '').trim() || null,
    ...flags,
  };
}

/** Parse an hourly-rate input: empty = null (no rate), otherwise a
 *  non-negative dollar amount ("$" and "," are tolerated and stripped). */
function parseRate(raw: string): { ok: true; rate: number | null } | { ok: false; error: string } {
  const s = raw.trim();
  if (!s) return { ok: true, rate: null };
  const n = Number(s.replace(/[$,]/g, ''));
  if (!Number.isFinite(n) || n < 0) {
    return { ok: false, error: 'Hourly rate must be a non-negative number.' };
  }
  return { ok: true, rate: n };
}

async function requireManager() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'admin' && user.role !== 'manager') {
    throw new Error('Not authorized.');
  }
  return user;
}

const ADMIN_ONLY = 'Only an admin can change an admin account.';

/**
 * Managers look after employees and other managers. An admin account is
 * admins' alone to touch: a manager who could reset an admin's password, or
 * make a new admin, would be an admin in all but name.
 *
 * Returns the message to refuse with, or null when `me` may act on the target.
 */
async function adminGuard(me: User, targetId: number): Promise<string | null> {
  if (me.role === 'admin') return null;
  const role = await getUserRole(targetId);
  if (role === 'admin') return ADMIN_ONLY;
  return null;
}

export interface UserFormState {
  error?: string;
  success?: string;
}

/**
 * Check a proposed manager assignment. Returns an error message, or null when
 * the assignment is valid. `userId` is null when the report doesn't exist yet
 * (user creation), so self-assignment/cycles are impossible.
 */
async function validateManager(userId: number | null, managerId: number): Promise<string | null> {
  if (userId !== null && managerId === userId) {
    return 'A user cannot be their own manager.';
  }
  const manager = await getUserManagerInfo(managerId);
  if (!manager) return 'Selected manager does not exist.';
  if (!manager.active) return 'Selected manager is not an active user.';
  if (manager.role !== 'admin' && manager.role !== 'manager') {
    return 'Selected manager must have the admin or manager role.';
  }

  // Walk up the chain from the proposed manager; if the user being assigned
  // already appears above them, the assignment would create a reporting cycle.
  if (userId !== null && (await managerChainContains(managerId, userId))) {
    return 'That assignment would create a reporting cycle (the selected manager already reports up to this user).';
  }
  return null;
}

export async function createUserAction(
  _prev: UserFormState,
  formData: FormData
): Promise<UserFormState> {
  const me = await requireManager();
  const name = String(formData.get('name') ?? '').trim();
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const password = String(formData.get('password') ?? '');
  const role = String(formData.get('role') ?? 'employee') as Role;

  if (!name || !email || !password) return { error: 'All fields are required.' };
  const policy = checkPassword(password, email);
  if (!policy.ok) return { error: policy.error };
  if (!ROLES.includes(role)) return { error: 'Invalid role.' };
  if (role === 'admin' && me.role !== 'admin') return { error: 'Only an admin can create an admin account.' };
  if (await emailExists(email)) return { error: 'A user with that email already exists.' };

  const managerRaw = String(formData.get('manager_id') ?? '').trim();
  let managerId: number | null = null;
  if (managerRaw) {
    managerId = Number(managerRaw);
    if (!Number.isInteger(managerId)) return { error: 'Invalid manager.' };
    const err = await validateManager(null, managerId);
    if (err) return { error: err };
  }

  const parsed = parseRate(String(formData.get('hourly_rate') ?? ''));
  if (!parsed.ok) return { error: parsed.error };

  const emailFields = readEmailFields(formData);
  const newId = await createUserRow({
    name,
    email,
    password_hash: hashPassword(password),
    role,
    manager_id: managerId,
    hourly_rate: parsed.rate,
    ...emailFields,
  });
  void recordAudit({
    kind: 'user_created',
    actorId: me.id,
    targetId: newId,
    email,
    ip: await clientIp(),
    detail: { role },
  });

  // Welcome the new user by email (best-effort — the account already exists).
  // Same address fallback the subscription emails use: personal -> work -> login.
  const to = emailFields.personal_email || emailFields.work_email || email;
  const firstName = name.split(/\s+/)[0] || '';
  const origin = await appOrigin();
  const sent = await sendWelcomeEmail(to, firstName, email, `${origin}/login`);

  revalidatePath('/settings/users');
  return {
    success:
      sent.status === 'sent'
        ? `Added ${name}. Welcome email sent to ${to}.`
        : `Added ${name}. (Welcome email not sent: ${sent.reason ?? 'unknown'})`,
  };
}

export async function updateUserSubscriptionsAction(
  _prev: UserFormState,
  formData: FormData
): Promise<UserFormState> {
  const me = await requireManager();
  const id = Number(formData.get('id'));
  if (!id) return { error: 'Missing user id.' };
  const refused = await adminGuard(me, id);
  if (refused) return { error: refused };
  await updateUserEmailFields(id, readEmailFields(formData));
  revalidatePath('/settings/users');
  return { success: 'Subscriptions updated.' };
}

/**
 * Rename an account or change the address it signs in with. The address is
 * what the person types at the login screen, so it has to stay unique; a
 * change is recorded in the activity log like every other account edit.
 */
export async function updateUserProfileAction(
  id: number,
  input: { name: string; email: string }
): Promise<{ ok: boolean; error?: string }> {
  const me = await requireManager();
  const refused = await adminGuard(me, id);
  if (refused) return { ok: false, error: refused };
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name) return { ok: false, error: 'A name is required.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  const current = await getUserById(id);
  if (!current) return { ok: false, error: 'User not found.' };
  if (await emailTakenByOther(email, id)) {
    return { ok: false, error: 'Another user already signs in with that email.' };
  }
  if (name === current.name && email === current.email) return { ok: true };
  await updateUserProfile(id, { name, email });
  void recordAudit({
    kind: 'user_profile_changed',
    actorId: me.id,
    targetId: id,
    email,
    ip: await clientIp(),
    detail: {
      ...(name !== current.name ? { name } : {}),
      ...(email !== current.email ? { email } : {}),
    },
  });
  revalidatePath('/settings/users');
  return { ok: true };
}

export async function changeRoleAction(id: number, role: Role): Promise<{ ok: boolean; error?: string }> {
  const me = await requireManager();
  if (!ROLES.includes(role)) return { ok: false, error: 'Invalid role.' };
  const current = await getUserRole(id);
  // Only admins can grant admin, and only admins can take it away.
  if ((role === 'admin' || current === 'admin') && me.role !== 'admin') {
    return { ok: false, error: ADMIN_ONLY };
  }
  // Don't allow removing the last admin.
  if (current === 'admin' && role !== 'admin' && (await countAdmins()) <= 1) {
    return { ok: false, error: 'Cannot demote the last admin.' };
  }
  await setUserRole(id, role);
  void recordAudit({
    kind: 'user_role_changed',
    actorId: me.id,
    targetId: id,
    ip: await clientIp(),
    detail: { from: current ?? null, to: role },
  });
  revalidatePath('/settings/users');
  return { ok: true };
}

export async function toggleActiveAction(id: number, active: boolean): Promise<{ ok: boolean; error?: string }> {
  const me = await requireManager();
  if (id === me.id) return { ok: false, error: "You can't deactivate your own account." };
  const refused = await adminGuard(me, id);
  if (refused) return { ok: false, error: refused };
  if (!active && (await getUserRole(id)) === 'admin' && (await countAdmins()) <= 1) {
    return { ok: false, error: 'Cannot deactivate the last admin.' };
  }
  await setUserActive(id, active);
  void recordAudit({
    kind: active ? 'user_reactivated' : 'user_deactivated',
    actorId: me.id,
    targetId: id,
    ip: await clientIp(),
  });
  revalidatePath('/settings/users');
  return { ok: true };
}

export async function deleteUserAction(id: number): Promise<{ ok: boolean; error?: string }> {
  const me = await requireManager();
  if (id === me.id) return { ok: false, error: "You can't delete your own account." };
  const refused = await adminGuard(me, id);
  if (refused) return { ok: false, error: refused };
  // Never remove the last remaining admin.
  if ((await getUserRole(id)) === 'admin' && (await countAdmins()) <= 1) {
    return { ok: false, error: 'Cannot delete the last admin.' };
  }
  const gone = await getUserManagerInfo(id);
  await deleteUser(id);
  void recordAudit({
    kind: 'user_deleted',
    actorId: me.id,
    targetId: id,
    ip: await clientIp(),
    detail: gone ? { role: gone.role } : null,
  });
  revalidatePath('/settings/users');
  return { ok: true };
}

export async function setUserManagerAction(
  userId: number,
  managerId: number | null
): Promise<{ ok: boolean; error?: string }> {
  const me = await requireManager();
  if (!Number.isInteger(userId)) return { ok: false, error: 'Missing user id.' };
  const refused = await adminGuard(me, userId);
  if (refused) return { ok: false, error: refused };
  if (!(await getUserManagerInfo(userId))) return { ok: false, error: 'User not found.' };
  if (managerId !== null) {
    if (!Number.isInteger(managerId)) return { ok: false, error: 'Invalid manager.' };
    const err = await validateManager(userId, managerId);
    if (err) return { ok: false, error: err };
  }
  await setUserManager(userId, managerId);
  void recordAudit({
    kind: 'user_manager_changed',
    actorId: me.id,
    targetId: userId,
    ip: await clientIp(),
    detail: { manager_id: managerId },
  });
  revalidatePath('/settings/users');
  return { ok: true };
}

export async function setUserRateAction(id: number, rateInput: string) {
  const me = await requireManager();
  const refused = await adminGuard(me, id);
  if (refused) return { ok: false, error: refused };
  const parsed = parseRate(rateInput);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  await setUserRate(id, parsed.rate);
  void recordAudit({
    kind: 'user_rate_changed',
    actorId: me.id,
    targetId: id,
    ip: await clientIp(),
    detail: { rate: parsed.rate },
  });
  revalidatePath('/settings/users');
  revalidatePath('/timesheets');
  return { ok: true };
}

/**
 * Put a user in or out of the crew week. Nothing about their access or their
 * time changes — only whether the schedule offers to book them — and days they
 * are already booked on stay booked, so a published schedule doesn't move.
 */
export async function setUserSchedulableAction(id: number, schedulable: boolean) {
  const me = await requireManager();
  const refused = await adminGuard(me, id);
  if (refused) return { ok: false, error: refused };
  await setUserSchedulable(id, schedulable);
  revalidatePath('/settings/users');
  revalidatePath('/schedule');
  void announceScheduleChange();
  return { ok: true };
}

export async function resetPasswordAction(id: number, password: string) {
  const me = await requireManager();
  const refused = await adminGuard(me, id);
  if (refused) return { ok: false, error: refused };
  const target = await getUserManagerInfo(id);
  if (!target) return { ok: false, error: 'User not found.' };
  const policy = checkPassword(password, target.email);
  if (!policy.ok) return { ok: false, error: policy.error };
  await setUserPassword(id, hashPassword(password));
  void recordAudit({
    kind: 'password_set_by_admin',
    actorId: me.id,
    targetId: id,
    email: target.email,
    ip: await clientIp(),
  });
  revalidatePath('/settings/users');
  return { ok: true };
}
