'use client';

import { useState, useTransition } from 'react';
import { sendMonthlyBackupNowAction } from '@/app/actions/backup';

/** Admin-only manual trigger for the month-end backup email. */
export function SendBackupEmail() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  function send() {
    setMsg(null);
    start(async () => {
      const res = await sendMonthlyBackupNowAction();
      if (!res.ok) {
        setMsg({ kind: 'err', text: res.error ?? 'Send failed.' });
        return;
      }
      const r = res.result!;
      if (r.status === 'skipped') {
        setMsg({ kind: 'ok', text: `Skipped: ${r.reason ?? 'nothing to send.'}` });
      } else {
        const how =
          r.sizeMb == null
            ? ''
            : r.attached
              ? ` (${r.sizeMb.toFixed(1)} MB, attached)`
              : ` (${r.sizeMb.toFixed(1)} MB — too large to attach, so the email links to it)`;
        setMsg({
          kind: 'ok',
          text: `Sent the ${res.monthLabel} backup to ${r.count} of ${r.attempted} subscriber${r.attempted === 1 ? '' : 's'}${how}.`,
        });
      }
    });
  }

  return (
    <div className="space-y-3">
      {msg && (
        <p
          className={`rounded-lg px-3 py-2 text-sm ${
            msg.kind === 'ok'
              ? 'bg-brand-green/15 text-brand-green-dark'
              : 'bg-red-50 text-red-700'
          }`}
        >
          {msg.text}
        </p>
      )}
      <button className="btn-primary" onClick={send} disabled={pending}>
        {pending ? 'Building and sending…' : 'Send last month’s backup now'}
      </button>
    </div>
  );
}
