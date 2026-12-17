'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { Project, ProjectInvoiceWithFile } from '@/lib/types';
import { money, shortDate } from '@/lib/format';
import {
  awaitingPurchaseOrder,
  poOverrun,
  purchaseOrderStatus,
  BILLING_STAGE_LABELS,
  type BillingSummary,
} from '@/lib/billing';
import { BillingStageBadge, EmptyState } from '@/components/ui';
import { PrintMeta } from '@/components/print';
import { readListFilters, writeListFilters } from '@/lib/list-state';
import { BillingStageControls } from '@/components/billing/BillingStageControls';
import { InvoiceSection } from '@/components/billing/InvoiceSection';
import { PurchaseOrderCard } from '@/components/billing/PurchaseOrderCard';
import { listJobInvoicesAction } from '@/app/actions/billing';
import { jobHref } from '@/lib/origins';
import { ProposalPanel } from './ProposalPanel';

/**
 * The billing desk's list: the jobs with billing still to go out, and the
 * means to send it from the row.
 *
 * Opening a row brings the job's billing down into the page — its PO, to
 * record if it is missing, and its invoice ledger, to add the invoice and the
 * date it went out. "Proposal" on any row slides the quote's lines in from the
 * side, so the invoice is written off what the customer agreed to. A job stays
 * on the list until everything it is worth has gone out, then leaves on its
 * own; paying is tracked on the job.
 *
 * The ledger for a row is fetched when that row is opened rather than shipped
 * with the page, so the desk stays the size of the queue.
 */

export interface DeskRow {
  project: Project;
  summary: BillingSummary;
  holdReason: string | null;
  closedByName: string | null;
}

type SortKey = 'customer' | 'name' | 'age' | 'contract' | 'invoiced' | 'leftToBill';
type SortDir = 'asc' | 'desc';

const COLUMNS: { key: SortKey; label: string; align?: 'right'; width?: string }[] = [
  { key: 'customer', label: 'Customer', width: 'min-w-[9.5rem]' },
  { key: 'name', label: 'Job' },
  { key: 'contract', label: 'Contract', align: 'right' },
  { key: 'invoiced', label: 'Invoiced', align: 'right' },
  { key: 'leftToBill', label: 'Left to Bill', align: 'right' },
  { key: 'age', label: 'Completed' },
];

type SavedFilters = { search: string; sortKey: SortKey; sortDir: SortDir };

function isSortKey(v: unknown): v is SortKey {
  return COLUMNS.some((c) => c.key === v);
}

function text(a: string | null, b: string | null): number {
  const av = a ?? '';
  const bv = b ?? '';
  if (!av && !bv) return 0;
  if (!av) return 1;
  if (!bv) return -1;
  return av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
}

function compare(a: DeskRow, b: DeskRow, key: SortKey): number {
  switch (key) {
    case 'customer':
      return text(a.project.customer, b.project.customer);
    case 'name':
      return text(a.project.name, b.project.name);
    case 'age': {
      const av = a.summary.ageDays;
      const bv = b.summary.ageDays;
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      return av - bv;
    }
    case 'contract':
      return a.summary.contract - b.summary.contract;
    case 'invoiced':
      return a.summary.invoiced - b.summary.invoiced;
    case 'leftToBill':
      return Math.max(0, a.summary.leftToBill) - Math.max(0, b.summary.leftToBill);
  }
}

export function BillingDesk({
  rows,
  tabLabel,
  /** A job to arrive on with its row already open (`/billing?job=`). */
  initialOpenId = null,
}: {
  rows: DeskRow[];
  tabLabel?: string;
  initialOpenId?: number | null;
}) {
  const [openId, setOpenId] = useState<number | null>(initialOpenId);
  const [ledgers, setLedgers] = useState<Record<number, ProjectInvoiceWithFile[]>>({});
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [proposalFor, setProposalFor] = useState<DeskRow['project'] | null>(null);

  const [search, setSearch] = useState('');
  // The desk's own question is "which job next", so it opens on the oldest.
  const [sortKey, setSortKey] = useState<SortKey>('age');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const load = useCallback(async (projectId: number) => {
    setLoadingId(projectId);
    setLoadError(null);
    try {
      const invoices = await listJobInvoicesAction(projectId);
      setLedgers((prev) => ({ ...prev, [projectId]: invoices }));
    } catch {
      setLoadError("Couldn't load this job's invoices. Try opening it again.");
    } finally {
      setLoadingId(null);
    }
  }, []);

  // Arriving on a job: its ledger loads as if the row had been clicked, and
  // the row is brought into view.
  useEffect(() => {
    if (initialOpenId == null) return;
    void load(initialOpenId);
    document.getElementById(`billing-row-${initialOpenId}`)?.scrollIntoView({ block: 'center' });
  }, [initialOpenId, load]);

  function toggle(projectId: number) {
    if (openId === projectId) {
      setOpenId(null);
      return;
    }
    setOpenId(projectId);
    setLoadError(null);
    // Re-fetch on every open: a ledger cached from an earlier open could be a
    // save behind the row's figures.
    void load(projectId);
  }

  // The search and sort come back when the user returns from a job. Restored
  // after mount so the server markup still matches.
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    const saved = readListFilters<SavedFilters>('billing');
    if (saved) {
      if (typeof saved.search === 'string') setSearch(saved.search);
      if (isSortKey(saved.sortKey)) setSortKey(saved.sortKey);
      if (saved.sortDir === 'asc' || saved.sortDir === 'desc') setSortDir(saved.sortDir);
    }
    setRestored(true);
  }, []);

  useEffect(() => {
    if (!restored) return;
    writeListFilters<SavedFilters>('billing', { search, sortKey, sortDir });
  }, [restored, search, sortKey, sortDir]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => {
      const p = r.project;
      return [p.customer, p.name, p.quote_number, p.category, p.location, p.po_number]
        .filter((v): v is string => Boolean(v))
        .some((v) => v.toLowerCase().includes(q));
    });
  }, [rows, search]);

  const sorted = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const c = compare(a, b, sortKey);
      return c !== 0 ? c * dir : a.project.id - b.project.id;
    });
  }, [filtered, sortKey, sortDir]);

  const leftToBill = filtered.reduce((t, r) => t + Math.max(0, r.summary.leftToBill), 0);

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'customer' || key === 'name' ? 'asc' : 'desc');
    }
  }

  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          className="input sm:w-72"
          placeholder="Search customer, job, quote #, PO #…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <p className="tnum text-sm text-brand-gray sm:ml-auto">
          <span className="font-semibold text-brand-ink">{filtered.length}</span>{' '}
          {filtered.length === 1 ? 'job' : 'jobs'} ·{' '}
          <span className="font-semibold text-brand-ink">{money(leftToBill)}</span> left to bill
        </p>
      </div>

      <PrintMeta
        meta={[
          tabLabel,
          `${filtered.length} ${filtered.length === 1 ? 'job' : 'jobs'}`,
          `${money(leftToBill)} left to bill`,
          search.trim() !== '' && `search "${search.trim()}"`,
        ]}
      />

      {filtered.length === 0 ? (
        <EmptyState title="No jobs match" hint="Try a different search." />
      ) : (
        <div className="card overflow-hidden">
          <div className="print-wrap overflow-x-auto">
            <table className="print-table w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-b border-surface-line text-left">
                  {COLUMNS.map((col) => {
                    const active = sortKey === col.key;
                    return (
                      <th
                        key={col.key}
                        aria-sort={
                          active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
                        }
                        className={`eyebrow whitespace-nowrap px-3 py-2.5 ${
                          col.align === 'right' ? 'text-right' : ''
                        } ${col.width ?? ''}`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSort(col.key)}
                          className={`inline-flex items-center gap-1 transition-colors duration-150 hover:text-brand-ink ${
                            active ? 'text-brand-ink' : ''
                          } ${col.align === 'right' ? 'flex-row-reverse' : ''}`}
                        >
                          {col.label}
                          <span
                            aria-hidden
                            className={`no-print text-[0.6rem] leading-none transition-opacity duration-150 ${
                              active ? 'opacity-100' : 'opacity-0'
                            }`}
                          >
                            {sortDir === 'asc' ? '▲' : '▼'}
                          </span>
                        </button>
                      </th>
                    );
                  })}
                  <th className="eyebrow whitespace-nowrap px-3 py-2.5">PO</th>
                  <th className="no-print w-40 px-3 py-2.5">
                    <span className="sr-only">Proposal, and bill this job</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((row) => (
                  <BillingDeskRow
                    key={row.project.id}
                    row={row}
                    columnCount={COLUMNS.length + 2}
                    open={openId === row.project.id}
                    loading={loadingId === row.project.id}
                    error={openId === row.project.id ? loadError : null}
                    invoices={ledgers[row.project.id]}
                    onToggle={() => toggle(row.project.id)}
                    onChanged={() => void load(row.project.id)}
                    onProposal={() => setProposalFor(row.project)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ProposalPanel
        job={
          proposalFor
            ? { id: proposalFor.id, name: proposalFor.name, customer: proposalFor.customer }
            : null
        }
        onClose={() => setProposalFor(null)}
      />
    </div>
  );
}

/**
 * One job on the desk: the row, and — when it's open — its PO and its invoice
 * ledger underneath, spanning the table.
 */
function BillingDeskRow({
  row,
  columnCount,
  open,
  loading,
  error,
  invoices,
  onToggle,
  onChanged,
  onProposal,
}: {
  row: DeskRow;
  columnCount: number;
  open: boolean;
  loading: boolean;
  error: string | null;
  invoices: ProjectInvoiceWithFile[] | undefined;
  onToggle: () => void;
  onChanged: () => void;
  onProposal: () => void;
}) {
  const { project: p, summary: s } = row;
  const panelId = `billing-job-${p.id}`;
  const meta = [p.quote_number, p.category, p.location].filter(Boolean).join(' · ');
  const poStatus = purchaseOrderStatus(p);
  const needsPo = awaitingPurchaseOrder(s.stage, p);
  const over = poOverrun(p, s.invoiced);

  return (
    <>
      <tr
        id={`billing-row-${p.id}`}
        onClick={onToggle}
        className={`cursor-pointer border-b border-surface-line transition-colors duration-100 hover:bg-black/[0.02] ${
          open ? 'bg-black/[0.02]' : 'last:border-0'
        }`}
      >
        <td className="px-3 py-3 font-semibold text-brand-ink">{p.customer}</td>
        <td className="max-w-[20rem] px-3 py-3">
          <span className="block truncate text-brand-ink" title={p.name}>
            {p.name}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-brand-gray">
            {meta && <span className="truncate">{meta}</span>}
            {s.stage !== 'ready_to_bill' && <BillingStageBadge stage={s.stage} urgency={s.urgency} />}
            {s.stage === 'on_hold' && row.holdReason && (
              <span className="truncate text-amber-700" title={row.holdReason}>
                {row.holdReason}
              </span>
            )}
          </span>
        </td>
        <td className="tnum whitespace-nowrap px-3 py-3 text-right text-brand-gray">
          {money(s.contract)}
        </td>
        <td className="tnum whitespace-nowrap px-3 py-3 text-right text-brand-gray">
          {money(s.invoiced)}
          {s.count > 0 && (
            <span className="mt-0.5 block text-xs text-brand-gray">
              {s.count} {s.count === 1 ? 'invoice' : 'invoices'}
              {s.unbilled > 0 ? ` · ${money(s.unbilled)} not sent` : ''}
            </span>
          )}
        </td>
        <td className="tnum whitespace-nowrap px-3 py-3 text-right font-semibold text-amber-700">
          {money(Math.max(0, s.leftToBill))}
        </td>
        <td
          className={`tnum whitespace-nowrap px-3 py-3 ${
            s.urgency === 'late' ? 'font-semibold text-red-600' : 'text-brand-gray'
          }`}
          title={s.ageDays == null ? 'Still running' : `${s.ageDays} days since completion`}
        >
          {p.completed_at ? shortDate(p.completed_at) : '—'}
          {s.ageDays != null && (
            <span className="mt-0.5 block text-xs font-normal text-brand-gray">
              {s.ageDays === 0 ? 'today' : `${s.ageDays}d ago`}
            </span>
          )}
        </td>
        {/* The PO, or the lack of one: the thing that most often stops an
            invoice going out. Opening the row is where it gets recorded. */}
        <td className="whitespace-nowrap px-3 py-3 text-xs">
          {poStatus === 'received' ? (
            <span className="font-medium text-brand-ink" title={p.po_amount != null ? `Authorizes ${money(p.po_amount)}` : 'Open against the contract'}>
              {p.po_number}
              {over != null && (
                <span className="block font-normal text-amber-700">{money(over)} over PO</span>
              )}
            </span>
          ) : poStatus === 'none' ? (
            <span className="text-brand-gray">No PO needed</span>
          ) : needsPo ? (
            <button
              type="button"
              className="no-print font-semibold text-amber-700 hover:underline"
              onClick={(e) => {
                e.stopPropagation();
                if (!open) onToggle();
              }}
            >
              {poStatus === 'awaiting' ? 'Awaiting PO' : '+ Add PO'}
            </button>
          ) : (
            <span className="text-brand-gray">—</span>
          )}
        </td>
        <td className="no-print whitespace-nowrap px-3 py-3 text-right">
          <button
            type="button"
            className="btn-secondary mr-1 px-2.5 py-1 text-xs"
            title="The quote's lines, beside the desk, to write the invoice from"
            onClick={(e) => {
              e.stopPropagation();
              onProposal();
            }}
          >
            Proposal
          </button>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={`${open ? 'Close' : 'Bill'} ${p.name} — ${BILLING_STAGE_LABELS[s.stage]}`}
            className="btn-ghost rounded-full p-1.5"
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
          >
            <ChevronDownIcon open={open} />
          </button>
        </td>
      </tr>

      {open && (
        <tr className="no-print border-b border-surface-line last:border-0">
          <td colSpan={columnCount} className="bg-black/[0.015] p-4" id={panelId}>
            <BillingStageControls
              projectId={p.id}
              summary={s}
              holdReason={row.holdReason}
              closedAt={p.billing_closed_at}
              closedByName={row.closedByName}
              onChanged={onChanged}
            />

            <div className="mt-4 grid gap-6 border-t border-surface-line pt-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
              <PurchaseOrderCard
                project={p}
                invoiced={s.invoiced}
                stage={s.stage}
                variant="inline"
                onChanged={onChanged}
              />
              <div>
                {error ? (
                  <p className="text-sm font-medium text-red-600">{error}</p>
                ) : invoices ? (
                  <InvoiceSection
                    project={p}
                    invoices={invoices}
                    variant="inline"
                    onSaved={onChanged}
                  />
                ) : (
                  <p className="py-3 text-sm text-brand-gray">
                    {loading ? 'Loading the invoices…' : 'Opening…'}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-surface-line pt-3 text-xs font-semibold">
              <button
                type="button"
                className="text-brand-green-dark hover:underline"
                onClick={onProposal}
              >
                Proposal line items
              </button>
              <Link href={jobHref(p.id, { from: 'billing' })} className="text-brand-green-dark hover:underline">
                Open the job →
              </Link>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function ChevronDownIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}
