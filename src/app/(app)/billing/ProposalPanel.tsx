'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Drawer } from '@/components/Drawer';
import { money } from '@/lib/format';
import { listProposalLinesAction, type ProposalLines } from '@/app/actions/billing';

/**
 * The proposal beside the invoice: the quote's customer-facing lines slid in
 * from the right, so an invoice can be written off what the customer agreed
 * to without leaving the desk or opening the quote.
 *
 * Read-only. The quote itself is a link away for anything more.
 */
export function ProposalPanel({
  job,
  onClose,
}: {
  /** The job whose proposal to show, or null for closed. */
  job: { id: number; name: string; customer: string } | null;
  onClose: () => void;
}) {
  const [data, setData] = useState<ProposalLines | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'none' | 'error'>('loading');

  useEffect(() => {
    if (!job) return;
    let cancelled = false;
    setState('loading');
    setData(null);
    listProposalLinesAction(job.id)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setState(res ? 'ready' : 'none');
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [job]);

  return (
    <Drawer
      open={job != null}
      onClose={onClose}
      eyebrow={job?.customer}
      title={job?.name ?? ''}
      actions={
        data && (
          <Link
            href={`/quotes/${data.quoteId}/edit?back=${encodeURIComponent('/billing')}`}
            className="btn-secondary px-3 py-1.5 text-xs"
          >
            Open quote →
          </Link>
        )
      }
    >
      {state === 'loading' && <p className="text-sm text-brand-gray">Loading the proposal…</p>}
      {state === 'error' && (
        <p className="text-sm font-medium text-red-600">Couldn&apos;t load the proposal.</p>
      )}
      {state === 'none' && (
        <p className="text-sm text-brand-gray">This job has no quote on file.</p>
      )}
      {state === 'ready' && data && (
        <div className="space-y-6">
          <div>
            <p className="eyebrow mb-2">
              Proposal{data.quoteNumber ? ` ${data.quoteNumber}` : ''}
            </p>
            <LineTable rows={data.base} total={data.total} totalLabel="Total" />
          </div>
          {data.options.map((opt) => (
            <div key={opt.name}>
              <p className="eyebrow mb-2">Option — {opt.name}</p>
              <LineTable rows={opt.rows} total={opt.total} totalLabel="Option total" />
            </div>
          ))}
        </div>
      )}
    </Drawer>
  );
}

function LineTable({
  rows,
  total,
  totalLabel,
}: {
  rows: ProposalLines['base'];
  total: number;
  totalLabel: string;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-brand-gray">No lines.</p>;
  }
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-surface-line text-left">
          <th className="eyebrow py-1.5 pr-2">Description</th>
          <th className="eyebrow whitespace-nowrap py-1.5 pr-2 text-right">Qty</th>
          <th className="eyebrow whitespace-nowrap py-1.5 text-right">Amount</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-b border-surface-line last:border-0">
            <td className="py-2 pr-2 text-brand-ink">{r.description}</td>
            <td className="tnum whitespace-nowrap py-2 pr-2 text-right text-brand-gray">
              {r.quantity}
              {r.unit ? ` ${r.unit}` : ''}
            </td>
            <td className="tnum whitespace-nowrap py-2 text-right font-medium text-brand-ink">
              {money(r.amount, { cents: true })}
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={2} className="pt-2 text-right text-xs font-semibold uppercase tracking-wide text-brand-gray">
            {totalLabel}
          </td>
          <td className="tnum whitespace-nowrap pt-2 text-right font-bold text-brand-ink">
            {money(total, { cents: true })}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}
