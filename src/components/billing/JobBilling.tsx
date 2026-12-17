'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { Project, ProjectInvoiceWithFile, ProjectValueChange } from '@/lib/types';
import { money } from '@/lib/format';
import {
  billingVariance,
  contractLocked,
  contractRevised,
  BILLING_SLA,
  type BillingSummary,
} from '@/lib/billing';
import { BillingStageBadge } from '@/components/ui';
import { BillingStageControls } from './BillingStageControls';
import { ContractValueControl } from './ContractValueControl';
import { ContractValueHistory } from './ContractValueHistory';
import { PurchaseOrderCard } from './PurchaseOrderCard';
import { InvoiceSection } from './InvoiceSection';

/**
 * Everything about the money on one job, in one card: where it stands, the
 * figures, the contract value and its history, the customer's PO, and the
 * invoice ledger the figures are derived from.
 *
 * The pieces are the same components the billing desk opens inline, so a job's
 * billing reads and behaves identically whichever way you came at it. What this
 * card adds is only the order they sit in, and the facts between them — the
 * explanations live in the tooltips, not on the page.
 */
export function JobBilling({
  project,
  summary,
  invoices,
  valueChanges,
  holdReason,
  closedAt,
  closedByName,
  soldAt,
  deskHref,
}: {
  project: Project;
  summary: BillingSummary;
  invoices: ProjectInvoiceWithFile[];
  valueChanges: ProjectValueChange[];
  holdReason: string | null;
  closedAt: string | null;
  closedByName: string | null;
  /** What the job was sold for, before any change order. */
  soldAt: number;
  /** This job's row on the billing desk. */
  deskHref: string;
}) {
  const [history, setHistory] = useState(false);
  const variance = billingVariance(summary);
  const revised = contractRevised(summary.contract, soldAt);
  const sla =
    summary.stage === 'ready_to_bill' || summary.stage === 'invoiced'
      ? BILLING_SLA[summary.stage]
      : null;

  return (
    <div className="card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="brand-heading text-sm text-brand-gray">Billing</h2>
          <BillingStageBadge stage={summary.stage} urgency={summary.urgency} />
          {summary.ageDays != null && (
            <span className="text-xs text-brand-gray">
              Completed{' '}
              {summary.ageDays === 0 ? 'today' : `${summary.ageDays} days ago`}
              {sla && summary.urgency !== 'none' && (
                <span className={summary.urgency === 'late' ? 'text-red-600' : 'text-amber-700'}>
                  {' · '}
                  {summary.stage === 'ready_to_bill' ? 'not invoiced' : 'past terms'} ({sla.late}
                  + days is late)
                </span>
              )}
            </span>
          )}
        </div>
        <Link
          href={deskHref}
          className="no-print text-xs font-semibold text-brand-green-dark hover:underline"
        >
          Open on the billing desk →
        </Link>
      </div>

      <BillingStageControls
        projectId={project.id}
        summary={summary}
        holdReason={holdReason}
        closedAt={closedAt}
        closedByName={closedByName}
        allowCloseOut={false}
      />

      {/* The figures, contract-first: what the job is worth, what has been
          raised against it, and what is still owed. */}
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-surface-line pt-4 sm:grid-cols-5">
        <Figure
          label="Contract"
          value={money(summary.contract)}
          hint={revised ? `Sold at ${money(soldAt)}` : undefined}
        />
        <Figure label="Invoiced" value={money(summary.invoiced, { cents: true })} />
        <Figure
          label="Left to Bill"
          value={money(Math.max(0, summary.leftToBill), { cents: true })}
          strong={summary.leftToBill > 0 && summary.stage !== 'closed'}
        />
        <Figure label="Paid" value={money(summary.paid, { cents: true })} />
        <Figure
          label="Outstanding"
          value={money(summary.outstanding, { cents: true })}
          strong={summary.outstanding > 0}
        />
      </dl>

      {(summary.unbilled > 0 || variance) && (
        <div className="mt-3 space-y-1 text-xs text-amber-700">
          {summary.unbilled > 0 && (
            <p>{money(summary.unbilled, { cents: true })} raised, not sent.</p>
          )}
          {variance === 'short' && (
            <p>{money(summary.uninvoiced, { cents: true })} of the contract has no invoice.</p>
          )}
          {variance === 'over' && (
            <p>Invoiced {money(-summary.uninvoiced, { cents: true })} over the contract.</p>
          )}
        </div>
      )}

      {/* The contract value and why it is what it is — the number the
          over-contract flag above is measured against. */}
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-surface-line pt-4 text-sm">
        <span className="text-brand-gray">Contract value</span>
        <span className="tnum font-semibold text-brand-ink">
          {money(project.value, { cents: true })}
        </span>
        {revised && (
          <span className="tnum text-xs text-brand-gray">
            sold at {money(soldAt, { cents: true })} · {valueChanges.length}{' '}
            {valueChanges.length === 1 ? 'change' : 'changes'}
          </span>
        )}
        <ContractValueControl
          projectId={project.id}
          projectName={project.name}
          locked={contractLocked(summary.stage)}
        />
        {valueChanges.length > 0 && (
          <button
            type="button"
            className="text-xs font-medium text-brand-gray hover:text-brand-ink hover:underline"
            aria-expanded={history}
            onClick={() => setHistory((h) => !h)}
          >
            {history ? 'Hide history' : 'History'}
          </button>
        )}
      </div>
      {history && (
        <div className="mt-2">
          <ContractValueHistory changes={valueChanges} />
        </div>
      )}

      <div className="mt-4 border-t border-surface-line pt-4">
        <PurchaseOrderCard
          project={project}
          invoiced={summary.invoiced}
          stage={summary.stage}
          variant="inline"
        />
      </div>

      <div className="mt-4 border-t border-surface-line pt-4">
        <InvoiceSection project={project} invoices={invoices} variant="inline" />
      </div>
    </div>
  );
}

function Figure({
  label,
  value,
  strong,
  hint,
}: {
  label: string;
  value: string;
  strong?: boolean;
  hint?: string;
}) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-brand-gray">{label}</dt>
      <dd
        className={`tnum mt-0.5 text-lg font-semibold ${
          strong ? 'text-amber-700' : 'text-brand-ink'
        }`}
      >
        {value}
      </dd>
      {hint && <p className="tnum mt-0.5 text-xs text-brand-gray">{hint}</p>}
    </div>
  );
}
