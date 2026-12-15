import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { listBillingProjects } from '@/lib/data';
import { money } from '@/lib/format';
import { billingSummary } from '@/lib/billing';
import { PageHeader, StatCard, EmptyState } from '@/components/ui';
import { PrintButton } from '@/components/print';
import { ListMemory } from '@/components/ListMemory';
import { BillingDesk, type DeskRow } from './BillingDesk';

export const dynamic = 'force-dynamic';

/**
 * The billing desk: the jobs with billing still to go out, and nothing else.
 *
 * A job is on the list from the day it is marked Completed (or the day
 * anything is invoiced against it) until everything it is worth has gone out
 * to the customer — then it leaves on its own. Whether it has been paid is the
 * job's own business, read on its page. Jobs parked with a reason sit on their
 * own tab so the list to work is only the list to work.
 *
 * This page only computes and lays out. Every write behind an opened row goes
 * through the same components and actions the job's page uses.
 */

const TABS: { key: string; label: string }[] = [
  { key: 'ready', label: 'Ready to Bill' },
  { key: 'hold', label: 'On Hold' },
];

/** Still has billing to go out: not signed off, and not everything has been sent. */
function stillToBill(r: DeskRow): boolean {
  return r.summary.stage !== 'closed' && r.summary.leftToBill > 0;
}

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ stage?: string; job?: string }>;
}) {
  const me = await getCurrentUser();
  if (!me) redirect('/login');
  // Same gate as Settings — what every customer owes us isn't an employee's view.
  if (me.role !== 'admin' && me.role !== 'manager') redirect('/projects');

  const { stage, job } = await searchParams;

  const desk = await listBillingProjects();
  const rows: DeskRow[] = desk
    .map((d) => ({
      project: d.project,
      summary: billingSummary(d.project, d.tally),
      holdReason: d.project.billing_hold_reason,
      closedByName: d.closed_by_name,
    }))
    .filter(stillToBill);

  const held = rows.filter((r) => r.summary.stage === 'on_hold');
  const ready = rows.filter((r) => r.summary.stage !== 'on_hold');

  // `?job=` lands on one job with its row already open — the link the job's
  // own Billing card offers. With no tab named, the tab is whichever one that
  // job is on, so the row is actually there to open.
  const focusId = job != null && Number.isFinite(Number(job)) ? Number(job) : null;
  const focusRow = focusId != null ? rows.find((r) => r.project.id === focusId) : undefined;
  const tab =
    TABS.find((t) => t.key === stage) ??
    (focusRow?.summary.stage === 'on_hold' ? TABS[1] : TABS[0]);
  const shown = tab.key === 'hold' ? held : ready;
  const counts: Record<string, number> = { ready: ready.length, hold: held.length };

  // The billing sitting on the desk: for a job nothing has gone out for, that
  // is its contract value — or whatever has been raised against it, when a
  // change order has already pushed a draft invoice past the contract.
  const readyValue = ready
    .filter((r) => r.summary.stage === 'ready_to_bill')
    .reduce((t, r) => t + Math.max(r.summary.contract, r.summary.invoiced), 0);
  const readyCount = ready.filter((r) => r.summary.stage === 'ready_to_bill').length;
  const leftToBill = rows.reduce((t, r) => t + Math.max(0, r.summary.leftToBill), 0);

  return (
    <div className="print-landscape">
      {/* Remembers this tab + scroll offset so a job's "← Back to Billing" lands here. */}
      <ListMemory listKey="billing" />
      <PageHeader title="Billing" subtitle="Finished work with billing still to go out">
        <PrintButton title="Print this billing list" />
        <Link href="/projects?status=completed" className="btn-secondary">
          Completed Jobs
        </Link>
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 print:gap-2 lg:max-w-xl">
        <StatCard
          label="Ready to Bill"
          value={money(readyValue)}
          accent="amber"
          hint={`${readyCount} ${readyCount === 1 ? 'job' : 'jobs'} finished, nothing sent`}
        />
        <StatCard
          label="Left to Bill"
          value={money(leftToBill)}
          accent="gray"
          hint="Contract value not yet invoiced out"
        />
      </div>

      <div className="no-print mt-6 mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="segmented">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={`/billing?stage=${t.key}`}
              className={`segment ${tab.key === t.key ? 'segment-on' : ''}`}
            >
              {t.label}
              <span className="tnum ml-1.5 opacity-60">{counts[t.key]}</span>
            </Link>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <EmptyState
          title={tab.key === 'hold' ? 'No billing on hold' : 'Nothing waiting to be billed'}
          hint={
            rows.length === 0
              ? 'Jobs land here once they are marked Completed, or as soon as anything is invoiced against them, and leave once everything has been billed out.'
              : undefined
          }
        />
      ) : (
        <BillingDesk rows={shown} tabLabel={tab.label} initialOpenId={focusRow?.project.id ?? null} />
      )}
    </div>
  );
}
