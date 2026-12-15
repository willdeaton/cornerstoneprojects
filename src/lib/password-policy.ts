/*
 * The one password rule, shared by every place a password is set: the admin
 * form, the manager's reset, the emailed self-service reset, and the admin
 * account the environment creates. Plain numbers and a list, no `server-only`,
 * so a form can show the same rule before it submits.
 */

export const MIN_PASSWORD_LENGTH = 12;
/** bcrypt ignores everything past 72 bytes; stop well before anyone finds out. */
export const MAX_PASSWORD_LENGTH = 64;

export const PASSWORD_RULE = `At least ${MIN_PASSWORD_LENGTH} characters.`;

/**
 * Passwords nobody should be allowed to keep. Not a breach list, which would
 * be millions of lines: the handful that turn up first in every credential
 * stuffing run, plus the ones this app itself once shipped as defaults.
 */
const COMMON = new Set(
  [
    'password', 'password1', 'password12', 'password123', 'password1234', 'passw0rd',
    'p@ssw0rd', 'p@ssword', 'letmein', 'welcome', 'welcome1', 'welcome123', 'welcome1234',
    'qwerty', 'qwertyuiop', 'qwerty123', 'qwerty1234', '123456', '1234567', '12345678',
    '123456789', '1234567890', '12345678910', '111111', '000000', 'abc123', 'abcd1234',
    'iloveyou', 'admin', 'administrator', 'admin123', 'admin1234', 'root', 'changeme',
    'change-me', 'change-me-please', 'changemeplease', 'temp', 'temp123', 'temporary',
    'temppassword', 'temppass', 'password!', 'password1!', 'monkey', 'dragon', 'sunshine',
    'princess', 'football', 'baseball', 'master', 'shadow', 'michael', 'superman',
    'trustno1', 'login', 'passwd', 'secret', 'cornerstone', 'cornerstone1', 'cornerstone123',
    'cornerstone2025', 'cornerstone2026', 'cornerstone2027', 'dlom', 'dlomgroup',
    'dlomgroup1', 'dlomgroup123', 'facility', 'facilities', 'projecttracker',
  ].map((p) => p.toLowerCase())
);

export interface PasswordCheck {
  ok: boolean;
  /** Why it was refused, written for the person who typed it. */
  error?: string;
}

/**
 * Check a proposed password. `email` is the account it is for, so a password
 * that is just the login address (or the part before the @) is refused too.
 */
export function checkPassword(password: string, email?: string | null): PasswordCheck {
  if (typeof password !== 'string' || password.length === 0) {
    return { ok: false, error: 'Enter a password.' };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, error: `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.` };
  }
  if (password.trim().length !== password.length) {
    return { ok: false, error: 'Password cannot start or end with a space.' };
  }

  const lower = password.toLowerCase();
  // "Password1234!" is still "password": strip the digits and punctuation
  // people bolt on to get past a length rule before looking it up.
  const core = lower.replace(/[^a-z]/g, '');
  if (COMMON.has(lower) || (core.length >= 4 && COMMON.has(core))) {
    return { ok: false, error: 'That password is too common. Choose something less guessable.' };
  }
  // The same character over and over, or the keyboard walked in a line.
  if (/^(.)\1+$/.test(password) || /^(0123456789|abcdefghij|1234567890)/.test(lower)) {
    return { ok: false, error: 'That password is too predictable. Choose something less guessable.' };
  }

  if (email) {
    const addr = email.trim().toLowerCase();
    const local = addr.split('@')[0] ?? '';
    if (lower === addr || (local.length >= 4 && lower.includes(local))) {
      return { ok: false, error: 'Password cannot be based on the email address.' };
    }
  }

  return { ok: true };
}
