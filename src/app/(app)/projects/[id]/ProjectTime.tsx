'use client';

import { useState } from 'react';
import type { TimeEntryWithUser } from '@/lib/data';
import { dateTime, duration } from '@/lib/format';

/**
 * The time on the job: the total, and the shifts behind it a click away. The
 * total is what the job page is read for; the entries are for checking it.
 */
export function ProjectTime({
  entries,
  totalHours,
}: {
  entries: TimeEntryWithUser[];
  totalHours: number;
}) {
  const [open, setOpen] = useState(false);
  const closed = entries.filter((e) => e.clock_out);
  const running = entries.length - closed.length;
  const contributors = new Set(entries.map((e) => e.user_name)).size;

  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="brand-heading text-sm text-brand-gray">Time Worked</h2>
          <p className="tnum text-2xl font-bold text-brand-ink">{totalHours.toFixed(1)}h</p>
          <p className="text-xs text-brand-gray">
            {closed.length} {closed.length === 1 ? 'entry' : 'entries'}
            {contributors > 0
              ? ` · ${contributors} ${contributors === 1 ? 'person' : 'people'}`
              : ''}
            {running > 0 ? ` · ${running} on the clock now` : ''}
          </p>
        </div>
        {entries.length > 0 && (
          <button
            type="button"
            className="text-sm font-medium text-brand-green-dark hover:underline"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? 'Hide entries' : 'Show entries'}
          </button>
        )}
      </div>

      {open && (
        <ul className="mt-4 divide-y divide-black/5 border-t border-surface-line">
          {entries.map((e) => (
            <li key={e.id} className="flex items-center justify-between py-2.5 text-sm">
              <div>
                <p className="font-medium text-brand-ink">{e.user_name}</p>
                <p className="text-xs text-brand-gray">
                  {dateTime(e.clock_in)}
                  {e.note ? ` · ${e.note}` : ''}
                </p>
              </div>
              <span
                className={`font-semibold ${e.clock_out ? 'text-brand-ink' : 'text-brand-green-dark'}`}
              >
                {e.clock_out ? duration(e.clock_in, e.clock_out) : 'In progress'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
