'use server';

import { getCurrentUser } from '@/lib/auth';
import { sendMonthlyBackupEmail, type SendBackupResult } from '@/lib/email/send';
import { priorMonthRange } from '@/lib/payroll-week';

/**
 * Send the month-end backup email for the month that just closed, right now.
 * Admin-only; deliberately bypasses the scheduler's once-a-month run-lock so a
 * missed month (or a subscriber who deleted theirs) can always be pushed out
 * by hand.
 */
export async function sendMonthlyBackupNowAction(): Promise<
  { ok: boolean; error?: string; result?: SendBackupResult; monthLabel?: string }
> {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') return { ok: false, error: 'Not authorized.' };

  const month = priorMonthRange();
  const result = await sendMonthlyBackupEmail(month);
  return {
    ok: result.status !== 'error',
    result,
    monthLabel: month.label,
    ...(result.status === 'error' ? { error: result.reason } : {}),
  };
}
