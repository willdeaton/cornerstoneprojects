import 'server-only';
import { getDb } from '../db';
import type { EmailConfig } from './transport';

/*
 * Email settings CRUD, the shared recipient resolver, and the atomic
 * single-statement run-lock helpers for scheduled jobs.
 */

/** The per-user boolean subscription flags this app supports. */
export const EMAIL_FLAGS = [
  'receives_new_project_emails',
  'receives_completion_emails',
  'receives_monthly_backup_emails',
] as const;

export type EmailFlag = (typeof EMAIL_FLAGS)[number];

export interface EmailSettings extends EmailConfig {
  id: number;
  // Legacy SMTP columns, from before delivery moved to the provider's HTTP
  // API. Never read. The credential columns are kept NULL by migrate(); the
  // host and port are harmless and ride along until a migration drops them.
  smtp_host: string | null;
  smtp_port: number | null;
  updated_at: string;
}

export interface Recipient {
  email: string;
  first_name: string;
}

/* -------------------------------------------------------- Settings upsert */

const SETTINGS_COLUMNS = 'id, from_name, from_email, smtp_host, smtp_port, updated_at';

/** Read the singleton settings row (guaranteed to exist after migrate()). */
export async function getEmailSettings(): Promise<EmailSettings> {
  const db = await getDb();
  const { rows } = await db.query(`SELECT ${SETTINGS_COLUMNS} FROM email_settings WHERE id = 1`);
  return rows[0] as EmailSettings;
}

export interface EmailSettingsInput {
  from_name?: string;
  from_email?: string;
}

/** Save the sender identity. The only settings there are; the API key lives in the environment. */
export async function saveEmailSettings(input: EmailSettingsInput): Promise<EmailSettings> {
  const db = await getDb();
  const { rows } = await db.query(
    `UPDATE email_settings
        SET from_name  = COALESCE($1, from_name),
            from_email = COALESCE($2, from_email),
            updated_at = now()
      WHERE id = 1
      RETURNING ${SETTINGS_COLUMNS}`,
    [input.from_name ?? null, input.from_email ?? null]
  );
  return rows[0] as EmailSettings;
}

/* ------------------------------------------------------- Recipient resolver */

/**
 * Active users who (a) carry the given boolean flag AND (b) have a resolvable
 * address. Email resolution falls back personal_email -> work_email -> email.
 */
export async function recipientsWithFlag(flag: EmailFlag): Promise<Recipient[]> {
  // Guard: flag is interpolated into SQL, so it must be a known column.
  if (!EMAIL_FLAGS.includes(flag)) {
    throw new Error(`Unknown email flag: ${flag}`);
  }
  const db = await getDb();
  const { rows } = await db.query(
    `SELECT name, personal_email, work_email, email
       FROM users
      WHERE active = 1 AND ${flag} = true`
  );
  const out: Recipient[] = [];
  for (const r of rows as {
    name: string;
    personal_email: string | null;
    work_email: string | null;
    email: string | null;
  }[]) {
    const email = r.personal_email || r.work_email || r.email;
    if (!email) continue;
    out.push({ email, first_name: (r.name || '').trim().split(/\s+/)[0] || '' });
  }
  return out;
}

/* thin per-type wrappers */
export const newProjectRecipients = () => recipientsWithFlag('receives_new_project_emails');
export const completionRecipients = () => recipientsWithFlag('receives_completion_emails');
export const monthlyBackupRecipients = () => recipientsWithFlag('receives_monthly_backup_emails');
