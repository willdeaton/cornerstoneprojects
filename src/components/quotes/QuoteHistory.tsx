'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { QuoteVersion } from '@/lib/types';
import { dateTime } from '@/lib/format';

/**
 * Every saved version of one quote, newest first.
 *
 * Each row is one save that changed something: when, by whom, and the
 * one-line summary of what moved — the total first, then the lines, then the
 * header fields. Opening a row shows the same thing field by field, with the
 * old and new values side by side; "View" opens the quote exactly as it was
 * saved at that version, as the customer document.
 *
 * The top row is the quote as it is now. The baseline row at the bottom is
 * either the quote as first created, or — for quotes older than the history —
 * the quote as it stood when tracking began.
 */
export function QuoteHistory({
  quoteId,
  versions,
}: {
  quoteId: number;
  versions: QuoteVersion[];
}) {
  const [openId, setOpenId] = useState<number | null>(null);

  if (versions.length === 0) {
    return (
      <p className="text-sm text-brand-gray">
        No history yet. Every save that changes this quote is recorded here, and any earlier
        version can be opened exactly as it was.
      </p>
    );
  }

  const latest = versions[0].version;

  return (
    <ul className="divide-y divide-black/5">
      {versions.map((v) => {
        const isCurrent = v.version === latest;
        const open = openId === v.id;
        const hasDetail = v.changes.length > 0;
        return (
          <li key={v.id} className="py-3">
            <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
              <span
                className={`badge tnum ${
                  isCurrent ? 'bg-brand-green/15 text-brand-green-dark' : 'bg-brand-ink/10 text-brand-ink'
                }`}
                title={isCurrent ? 'The quote as it is now' : undefined}
              >
                v{v.version}
                {isCurrent ? ' · current' : ''}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-brand-ink">
                  {v.summary || (v.version === 1 ? 'Quote created' : 'Saved')}
                </p>
                <p className="mt-0.5 text-xs text-brand-gray">
                  {dateTime(v.created_at)}
                  {v.changed_by_name ? ` · ${v.changed_by_name}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3 text-xs font-medium">
                {hasDetail && (
                  <button
                    type="button"
                    className="text-brand-gray hover:text-brand-ink hover:underline"
                    onClick={() => setOpenId(open ? null : v.id)}
                    aria-expanded={open}
                  >
                    {open ? 'Hide details' : `${v.changes.length} change${v.changes.length === 1 ? '' : 's'}`}
                  </button>
                )}
                <Link
                  href={`/quotes/${quoteId}/versions/${v.version}`}
                  className="text-brand-green-dark hover:underline"
                >
                  {isCurrent ? 'View' : 'View this version'} →
                </Link>
              </div>
            </div>

            {open && hasDetail && (
              <ul className="mt-3 space-y-2 rounded-lg border border-black/10 bg-black/[0.02] p-3">
                {v.changes.map((c, i) => (
                  <li key={i} className="text-xs">
                    <span className="font-semibold text-brand-ink">{c.label}</span>
                    {(c.from != null || c.to != null) && (
                      <span className="block break-words text-brand-gray">
                        {c.from != null && c.to != null ? (
                          <>
                            <span className="line-through decoration-brand-gray/60">{c.from}</span>
                            {' → '}
                            <span className="text-brand-ink">{c.to}</span>
                          </>
                        ) : c.to != null ? (
                          <span className="text-brand-ink">{c.to}</span>
                        ) : (
                          <span className="line-through decoration-brand-gray/60">{c.from}</span>
                        )}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
