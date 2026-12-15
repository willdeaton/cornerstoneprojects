'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Drawer } from '@/components/Drawer';
import { BillingStageBadge, OnHoldBadge, ProgressBar, ProjectStatusBadge } from '@/components/ui';
import { JobLifecycle } from './JobLifecycle';
import { getJobSnapshotAction, type JobSnapshot } from '@/app/actions/job-panel';
import { jobHref, type JobTab, type OriginKey } from '@/lib/origins';
import { dateTime, money, shortDate } from '@/lib/format';
import { TASK_STATUS_LABELS } from '@/lib/types';
import { awaitingPurchaseOrder, billingVariance, hasPurchaseOrder, poOverrun } from '@/lib/billing';

/**
 * The job, in a panel over the page you're on.
 *
 * Opened off the billing desk or the schedule, it answers "what is this job"
 * — where it stands, the dates, the phases and who's on them, the money, the
 * latest notes — without the trip to the job page and back. Every section is
 * headed by a link to the tab that edits it, carrying `from` so the job's own
 * "← Back" returns here, and the footer opens the whole job.
 *
 * Fetched when opened, every time: the row it was opened from came from the
 * server, and a snapshot cached from an earlier open could be a save behind.
 */
export function JobPanel({
  projectId,
  from,
  onClose,
}: {
  projectId: number | null;
  from: OriginKey;
  onClose: () => void;
}) {
  const [snap, setSnap] = useState<JobSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (projectId == null) return;
    let live = true;
    setLoading(true);
    setError(null);
    setSnap(null);
    getJobSnapshotAction(projectId, from)
      .then((res) => {
        if (!live) return;
        if ('error' in res) setError(res.error);
        else setSnap(res);
      })
      .catch(() => live && setError("Couldn't load this job. Try opening it again."))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [projectId, from]);

  const open = projectId != null;
  const p = snap?.project;
  const href = (tab: JobTab = '') => (projectId != null ? jobHref(projectId, { from, tab }) : '#');

  return (
    <Drawer
      open={open}
      onClose={onClose}
      eyebrow={p ? p.customer : 'Job'}
      title={p ? p.name : loading ? 'Opening…' : 'Job'}
      actions={
        open && (
          <Link href={href()} className="btn-secondary px-3 py-1.5 text-xs">
            Open full job →
          </Link>
        )
      }
    >
      {error ? (
        <p className="text-sm font-medium text-red-600">{error}</p>
      ) : !snap || !p ? (
        <p className="py-6 text-center text-sm text-brand-gray">Loading the job…</p>
      ) : (
        <div className="space-y-5">
          {/* Who, where, what it is. */}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <ProjectStatusBadge status={p.status} />
              {p.on_hold && <OnHoldBadge reason={p.on_hold_reason} since={p.on_hold_since} />}
              {snap.billing && (
                <BillingStageBadge stage={snap.billing.summary.stage} urgency={snap.billing.summary.urgency} />
              )}
            </div>
            <p className="mt-2 text-sm text-brand-gray">
              {p.category ?? 'Uncategorized'}
              {p.location ? ` · ${p.location}` : ''}
              {p.quote_number ? (
                <>
                  {' · Quote '}
                  {p.quote_id ? (
                    <Link
                      href={`/quotes/${p.quote_id}/edit?back=${encodeURIComponent(href())}`}
                      className="font-medium text-brand-green-dark underline underline-offset-2 hover:text-brand-ink"
                    >
                      {p.quote_number}
                    </Link>
                  ) : (
                    p.quote_number
                  )}
                </>
              ) : null}
            </p>
            {p.site_address && (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.site_address)}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1 block text-sm font-medium text-brand-green-dark hover:underline"
              >
                {p.site_address}
              </a>
            )}
            {snap.quoteRevised && (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                The quote has been revised since this job was sold.{' '}
                <Link href={href('billing')} className="font-semibold underline">
                  Review on Billing
                </Link>
              </p>
            )}
          </div>

          <JobLifecycle lifecycle={snap.lifecycle} compact />

          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Figure label="Contract" value={money(p.value)} />
            <Figure label="Progress" value={`${p.progress}%`}>
              <ProgressBar value={p.progress} />
            </Figure>
            <Figure label="Due" value={shortDate(p.due_date)} />
            <Figure label="Must Finish" value={shortDate(p.hard_finish_date)} />
          </dl>

          {/* Schedule */}
          <Section
            title="Schedule"
            href={href('schedule')}
            aside={
              snap.phases.length === 0
                ? 'Not planned yet'
                : `Projected finish ${shortDate(snap.projectedFinish)}`
            }
          >
            {snap.phases.length === 0 ? (
              <Empty>No phases yet — plan the work on the Schedule tab.</Empty>
            ) : (
              <ul className="divide-y divide-surface-line">
                {snap.phases.map((ph) => (
                  <li key={ph.id} className="py-2">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                      <span className="flex items-center gap-2">
                        <span className="text-sm font-medium text-brand-ink">{ph.name}</span>
                        <span className="badge bg-gray-100 text-gray-700">
                          {TASK_STATUS_LABELS[ph.status]}
                        </span>
                      </span>
                      <span className="tnum text-xs text-brand-gray">
                        {ph.start ? shortDate(ph.start) : '—'}
                        {ph.end ? ` – ${shortDate(ph.end)}` : ''}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-brand-gray">
                      {ph.crew}
                      {ph.short > 0 && (
                        <span className="text-amber-700"> · {ph.short} still to book</span>
                      )}
                    </p>
                    {ph.roster.length > 0 && (
                      <p className="mt-0.5 truncate text-xs text-brand-gray" title={ph.roster.join(', ')}>
                        {ph.roster.join(', ')}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {snap.crewDaysShort > 0 && (
              <Link
                href={`/schedule?job=${p.id}`}
                className="mt-2 inline-block text-xs font-semibold text-brand-green-dark hover:underline"
              >
                Staff it on the crew week →
              </Link>
            )}
          </Section>

          {/* Billing — billers only */}
          {snap.billing && (
            <Section title="Billing" href={href('billing')} aside={<DeskLink projectId={p.id} />}>
              <BillingBlock b={snap.billing} project={p} />
            </Section>
          )}

          {/* Notes */}
          <Section
            title="Notes & Files"
            href={href('notes')}
            aside={`${snap.counts.notes} internal · ${snap.counts.crewNotes} crew · ${snap.counts.files} ${
              snap.counts.files === 1 ? 'file' : 'files'
            }`}
          >
            {snap.notes.length === 0 && snap.crewNotes.length === 0 ? (
              <Empty>Nothing written on this job yet.</Empty>
            ) : (
              <div className="space-y-3">
                {snap.crewNotes.length > 0 && (
                  <div className="rounded-lg border border-brand-green/30 bg-brand-green/5 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-brand-green-dark">
                      For the crew
                    </p>
                    <ul className="mt-1 space-y-1">
                      {snap.crewNotes.map((n) => (
                        <li key={n.id} className="text-sm text-brand-ink">
                          {n.pinned && <span className="mr-1 text-xs text-brand-gray">📌</span>}
                          {n.body}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {snap.notes.map((n) => (
                  <div key={n.id}>
                    <p className="text-xs text-brand-gray">
                      <span className="font-semibold text-brand-ink">{n.author_name}</span> ·{' '}
                      {dateTime(n.created_at)}
                    </p>
                    <p className="whitespace-pre-wrap text-sm text-brand-ink/90">{n.body}</p>
                  </div>
                ))}
              </div>
            )}
          </Section>

          {/* Time */}
          <Section
            title="Time"
            href={href('time')}
            aside={`${snap.hours.toFixed(1)}h logged${
              snap.counts.timeEntries ? ` · ${snap.counts.timeEntries} entries` : ''
            }`}
          />

          {snap.billing && (
            <Section
              title="Receipts"
              href={href('receipts')}
              aside={
                snap.counts.receipts === 0
                  ? 'None yet'
                  : `${snap.counts.receipts} · ${money(snap.counts.receiptTotal, { cents: true })}`
              }
            />
          )}
        </div>
      )}
    </Drawer>
  );
}

function BillingBlock({
  b,
  project,
}: {
  b: NonNullable<JobSnapshot['billing']>;
  project: JobSnapshot['project'];
}) {
  const s = b.summary;
  const variance = billingVariance(s);
  const over = poOverrun(project, s.invoiced);
  return (
    <div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Figure label="Invoiced" value={money(s.invoiced)} />
        <Figure label="Left to Bill" value={money(Math.max(0, s.leftToBill))} strong={s.leftToBill > 0 && s.stage !== 'closed'} />
        <Figure label="Paid" value={money(s.paid)} />
        <Figure label="Outstanding" value={money(s.outstanding)} strong={s.outstanding > 0} />
      </dl>
      <div className="mt-2 space-y-1 text-xs">
        <p className="text-brand-gray">
          {hasPurchaseOrder(project) ? (
            <>
              PO <span className="font-semibold text-brand-ink">{project.po_number}</span>
              {project.po_amount != null ? ` · ${money(project.po_amount)}` : ' · open'}
              {project.po_date ? ` · ${shortDate(project.po_date)}` : ''}
            </>
          ) : awaitingPurchaseOrder(s.stage, project) ? (
            <span className="text-amber-700">No customer PO on file</span>
          ) : (
            'No PO recorded'
          )}
        </p>
        {s.ageDays != null && (
          <p className="text-brand-gray">
            Completed {s.ageDays === 0 ? 'today' : `${s.ageDays} days ago`}
            {s.urgency !== 'none' && (
              <span className={s.urgency === 'late' ? ' text-red-600' : ' text-amber-700'}>
                {' · '}
                {s.stage === 'ready_to_bill' ? 'still not invoiced' : 'past normal terms'}
              </span>
            )}
          </p>
        )}
        {s.unbilled > 0 && <p className="text-amber-700">{money(s.unbilled)} raised, not sent</p>}
        {variance === 'short' && <p className="text-amber-700">{money(s.uninvoiced)} uninvoiced</p>}
        {variance === 'over' && <p className="text-amber-700">{money(-s.uninvoiced)} over contract</p>}
        {over != null && <p className="text-amber-700">{money(over)} over the PO</p>}
        {b.holdReason && s.stage === 'on_hold' && (
          <p className="text-brand-gray-dark">
            <span className="font-semibold text-brand-ink">On hold —</span> {b.holdReason}
          </p>
        )}
        {b.closedAt && <p className="text-brand-gray">Closed out {shortDate(b.closedAt)}</p>}
      </div>
    </div>
  );
}

function DeskLink({ projectId }: { projectId: number }) {
  return (
    <Link href={`/billing?job=${projectId}`} className="font-semibold text-brand-green-dark hover:underline">
      On the desk →
    </Link>
  );
}

function Section({
  title,
  href,
  aside,
  children,
}: {
  title: string;
  href: string;
  aside?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section className="border-t border-surface-line pt-3">
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <Link
          href={href}
          className="brand-heading text-sm text-brand-ink hover:text-brand-green-dark"
          title={`Open the ${title} tab`}
        >
          {title} <span aria-hidden>›</span>
        </Link>
        {aside && <span className="text-xs text-brand-gray">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

function Figure({
  label,
  value,
  strong,
  children,
}: {
  label: string;
  value: string;
  strong?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-brand-gray">{label}</dt>
      <dd className={`tnum mt-0.5 text-base font-semibold ${strong ? 'text-amber-700' : 'text-brand-ink'}`}>
        {value}
      </dd>
      {children && <div className="mt-1">{children}</div>}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-brand-gray">{children}</p>;
}
