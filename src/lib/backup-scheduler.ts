import 'server-only';
import { getDb } from './db';
import { sendMonthlyBackupEmail } from './email/send';
import { zonedNow, priorMonthRange } from './payroll-week';

/*
 * The month-end backup job: when a month closes, the backup covering it — the
 * same workbook, invoice PDFs and project files that Settings → Backup
 * downloads — goes out by email to everyone subscribed to it under
 * Settings → Users.
 *
 * It sends on the first morning of the new month, not the last night of the
 * old one: the month's backup can only be complete once the month is over,
 * and a crew clocking out late on the 31st still belongs in it. The 5-minute
 * tick checks the clock in the payroll timezone (PAYROLL_TZ, default
 * America/Chicago) and fires from BACKUP_SEND_HOUR (default 06:00) onward,
 * with a catch-up window through the 7th so a server that was down on the
 * 1st still sends the month rather than skipping it.
 *
 * Duplicate-send protection mirrors the daily digests: an atomic
 * INSERT ... ON CONFLICT DO NOTHING run-lock in the settings table, keyed by
 * the month covered, so exactly one worker sends it even across restarts and
 * multiple processes. The claim is released only when the send actually
 * failed. A month with nobody subscribed, or with email unconfigured, is
 * settled rather than retried — otherwise every tick for a week would build a
 * zip nobody receives. The manual send under Settings → Email bypasses the
 * lock, so a missed month can always be pushed out by hand.
 *
 * This module is loaded lazily from instrumentation.ts, and only in the Node
 * runtime — importing it eagerly would pull `pg` into the Edge bundle.
 */

const CHECK_INTERVAL_MS = 5 * 60 * 1000;
/** Last day of the month on which a not-yet-sent backup still goes out. */
const CATCH_UP_THROUGH_DAY = 7;

/** Local hour (in PAYROLL_TZ) from which the month-end send may fire. */
function sendFromHour(): number {
  const raw = Number(process.env.BACKUP_SEND_HOUR);
  return Number.isInteger(raw) && raw >= 0 && raw <= 23 ? raw : 6;
}

/** One scheduler tick. Exported for the manual/test path; never throws. */
export async function runMonthlyBackupTick(): Promise<void> {
  try {
    const now = zonedNow();
    if (now.day > CATCH_UP_THROUGH_DAY) return;
    if (now.day === 1 && now.hour < sendFromHour()) return;

    const month = priorMonthRange();
    const lockKey = `backup_email_sent_${month.key}`;

    const db = await getDb();
    const claim = await db.query(
      `INSERT INTO settings (key, value) VALUES ($1, now()::text)
       ON CONFLICT (key) DO NOTHING`,
      [lockKey]
    );
    if (claim.rowCount !== 1) return;

    let result: Awaited<ReturnType<typeof sendMonthlyBackupEmail>> | undefined;
    try {
      result = await sendMonthlyBackupEmail(month);
    } finally {
      // Only a real failure retries; 'skipped' means the month is settled.
      if (!result || result.status === 'error') {
        await db.query('DELETE FROM settings WHERE key = $1', [lockKey]).catch(() => {});
      }
    }
    console.log(
      `[backup-email] ${month.label}: ${result.status}` +
        ` (${result.count}/${result.attempted} sent` +
        `${result.attached ? ', attached' : result.status === 'sent' ? ', linked' : ''}` +
        `${result.reason ? `; ${result.reason}` : ''})`
    );

    // Housekeeping: the month locks are one row a month, but there's no reason
    // to keep them forever.
    await db.query(
      `DELETE FROM settings
        WHERE key LIKE 'backup_email_sent_%' AND updated_at < now() - interval '400 days'`
    );
  } catch (err) {
    // Never crash the server over the scheduler.
    console.error('[backup-email] scheduler tick failed:', err);
  }
}

/** Start the 5-minute check. Safe to call once per server process. */
export function startMonthlyBackupScheduler(): void {
  const timer = setInterval(() => {
    void runMonthlyBackupTick();
  }, CHECK_INTERVAL_MS);
  // Don't let the interval keep the process alive on shutdown.
  timer.unref?.();
}
