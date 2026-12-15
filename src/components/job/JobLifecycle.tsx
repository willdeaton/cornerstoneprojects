'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { withFrom } from '@/lib/origins';
import type { Lifecycle } from '@/lib/job-lifecycle';

/**
 * The job's life on one line — quoted, sold, scheduled, worked, completed,
 * invoiced, paid, closed — with the step it is on lit up and each step a link
 * to the tab where it happens. Under it, the one obvious next move.
 *
 * Drawn from `jobLifecycle()` (pure), so it reads the same on the job page and
 * in the job panel. A client component only to carry `?from=` across its links.
 */
export function JobLifecycle({
  lifecycle,
  compact = false,
}: {
  lifecycle: Lifecycle;
  /** Tighter spacing for the side panel. */
  compact?: boolean;
}) {
  const from = useSearchParams().get('from');
  const { steps, next, note } = lifecycle;

  return (
    <div className={compact ? '' : 'card px-4 py-3'}>
      <ol className="flex flex-wrap items-center gap-y-1" aria-label="Where this job is">
        {steps.map((s, idx) => {
          const tone =
            s.state === 'done'
              ? 'text-brand-ink'
              : s.state === 'current'
                ? 'font-semibold text-brand-ink'
                : 'text-brand-gray';
          const dot =
            s.state === 'done'
              ? 'bg-brand-green'
              : s.state === 'current'
                ? 'bg-brand-green ring-4 ring-brand-green/25'
                : s.state === 'skipped'
                  ? 'border border-dashed border-brand-gray/60 bg-transparent'
                  : 'bg-brand-gray/30';
          return (
            <li key={s.key} className="flex items-center">
              {idx > 0 && (
                <span
                  aria-hidden
                  className={`mx-1.5 h-px w-4 sm:w-6 ${
                    s.state === 'done' || s.state === 'current' ? 'bg-brand-green' : 'bg-surface-line-strong'
                  }`}
                />
              )}
              <Link
                href={withFrom(s.href, from)}
                aria-current={s.state === 'current' ? 'step' : undefined}
                title={
                  s.state === 'skipped'
                    ? 'Added without a quote'
                    : s.state === 'current'
                      ? 'Where the job is now'
                      : undefined
                }
                className={`group inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-xs transition-colors hover:bg-black/[0.04] ${tone}`}
              >
                <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
                <span className={s.state === 'skipped' ? 'line-through decoration-brand-gray/60' : ''}>
                  {s.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      {(next || note) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          {next && (
            <Link
              href={withFrom(next.href, from)}
              className="inline-flex items-center gap-1 font-semibold text-brand-green-dark hover:underline"
            >
              <span className="text-brand-gray">Next:</span> {next.label} →
            </Link>
          )}
          {note && <span className="font-medium text-amber-800">{note}</span>}
        </div>
      )}
    </div>
  );
}
