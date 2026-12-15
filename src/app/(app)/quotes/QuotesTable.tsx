'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { jobHref } from '@/lib/origins';
import { quoteUndecided, type Quote } from '@/lib/types';
import { money, shortDate } from '@/lib/format';
import { QuoteStatusBadge, EmptyState } from '@/components/ui';
import { WonCelebration } from '@/components/WonCelebration';
import { MarkSoldDialog } from '@/components/quotes/MarkSoldDialog';
import type { PurchaseOrderForm } from '@/lib/purchase-order';
import { readListFilters, writeListFilters } from '@/lib/list-state';
import { QuoteActions } from './QuoteActions';
import {
  bulkDeleteQuotesAction,
  bulkMarkQuotesAwaitingResponseAction,
  bulkMarkQuotesLostAction,
  bulkMarkQuotesSoldAction,
} from '@/app/actions/quotes';

type SortKey =
  | 'quote_number'
  | 'customer'
  | 'project_name'
  | 'category'
  | 'date_received'
  | 'bid_value'
  | 'status';
type SortDir = 'asc' | 'desc';

const STATUS_ORDER: Record<Quote['status'], number> = {
  open: 0,
  awaiting_response: 1,
  sold: 2,
  lost: 3,
};

const COLUMNS: { key: SortKey; label: string; align?: 'right' }[] = [
  { key: 'quote_number', label: 'Quote #' },
  { key: 'customer', label: 'Customer' },
  { key: 'project_name', label: 'Project' },
  { key: 'category', label: 'Category' },
  { key: 'date_received', label: 'Received' },
  { key: 'bid_value', label: 'Bid Value', align: 'right' },
  { key: 'status', label: 'Status' },
];

/** What survives a trip into a quote and back. */
type SavedFilters = {
  search: string;
  category: string;
  sortKey: SortKey;
  sortDir: SortDir;
};

function isSortKey(v: unknown): v is SortKey {
  return COLUMNS.some((c) => c.key === v);
}

function compare(a: Quote, b: Quote, key: SortKey): number {
  switch (key) {
    case 'bid_value':
      return a.bid_value - b.bid_value;
    case 'status':
      return STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    case 'date_received': {
      // Sort chronologically; nulls sort last.
      const av = a.date_received ? Date.parse(a.date_received) : NaN;
      const bv = b.date_received ? Date.parse(b.date_received) : NaN;
      const an = Number.isNaN(av);
      const bn = Number.isNaN(bv);
      if (an && bn) return 0;
      if (an) return 1;
      if (bn) return -1;
      return av - bv;
    }
    default: {
      // String columns; nulls/empties sort last.
      const av = (a[key] ?? '') as string;
      const bv = (b[key] ?? '') as string;
      if (!av && !bv) return 0;
      if (!av) return 1;
      if (!bv) return -1;
      return av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
    }
  }
}

export function QuotesTable({ quotes }: { quotes: Quote[] }) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [sortKey, setSortKey] = useState<SortKey>('date_received');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  // How many quotes the last bulk sale actually converted; > 0 runs the party.
  const [soldCount, setSoldCount] = useState(0);
  // A bulk sale in progress: the quotes still to be asked about, in order, and
  // the answers given so far. The PO question is asked one quote at a time
  // before anything is converted, so cancelling part-way converts nothing.
  const [selling, setSelling] = useState<{
    ids: number[];
    index: number;
    answers: { id: number; po: PurchaseOrderForm }[];
  } | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const categories = useMemo(
    () =>
      (Array.from(new Set(quotes.map((q) => q.category).filter(Boolean))) as string[]).sort(
        (a, b) => a.localeCompare(b),
      ),
    [quotes],
  );

  // Search, category and sort are picked back up when the user returns from a
  // quote — the status tab lives in the URL, this is the rest of the view.
  // Restored after mount, not in the initial state, so the server-rendered
  // markup still matches.
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    const saved = readListFilters<SavedFilters>('quotes');
    if (saved) {
      if (typeof saved.search === 'string') setSearch(saved.search);
      if (typeof saved.category === 'string') setCategory(saved.category);
      if (isSortKey(saved.sortKey)) setSortKey(saved.sortKey);
      if (saved.sortDir === 'asc' || saved.sortDir === 'desc') setSortDir(saved.sortDir);
    }
    setRestored(true);
  }, []);

  useEffect(() => {
    if (!restored) return;
    writeListFilters<SavedFilters>('quotes', { search, category, sortKey, sortDir });
  }, [restored, search, category, sortKey, sortDir]);

  // A remembered category that this tab has no quotes for would otherwise blank
  // the table out with no obvious cause.
  const activeCategory = category !== 'all' && !categories.includes(category) ? 'all' : category;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotes.filter((quote) => {
      if (activeCategory !== 'all' && quote.category !== activeCategory) return false;
      if (!q) return true;
      return [quote.quote_number, quote.customer, quote.project_name, quote.category]
        .filter((v): v is string => Boolean(v))
        .some((v) => v.toLowerCase().includes(q));
    });
  }, [quotes, search, activeCategory]);

  const sorted = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const c = compare(a, b, sortKey);
      // Keep a stable tiebreak by id so equal rows don't jump around.
      return c !== 0 ? c * dir : a.id - b.id;
    });
  }, [filtered, sortKey, sortDir]);

  const total = filtered.reduce((s, q) => s + q.bid_value, 0);

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      // Numbers and dates feel most useful highest-first; text A→Z.
      setSortDir(key === 'bid_value' || key === 'date_received' ? 'desc' : 'asc');
    }
  }

  // Selection is scoped to the currently filtered rows so bulk actions never
  // touch quotes the user can't see. Prune any ids that drop out of the filter.
  const filteredIds = useMemo(() => filtered.map((q) => q.id), [filtered]);
  useEffect(() => {
    setSelected((prev) => {
      const allowed = new Set(filteredIds);
      const next = new Set<number>();
      for (const id of prev) if (allowed.has(id)) next.add(id);
      return next.size === prev.size ? prev : next;
    });
  }, [filteredIds]);

  const selectedQuotes = filtered.filter((q) => selected.has(q.id));
  const selectedIds = selectedQuotes.map((q) => q.id);
  // Sold / Lost apply to anything not yet decided; Awaiting Response only to
  // quotes still open (a quote already waiting on the customer stays put).
  const openSelectedIds = selectedQuotes.filter((q) => quoteUndecided(q.status)).map((q) => q.id);
  const awaitableSelectedIds = selectedQuotes.filter((q) => q.status === 'open').map((q) => q.id);
  const allSelected = filtered.length > 0 && selected.size === filtered.length;
  const someSelected = selected.size > 0 && !allSelected;

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected;
  }, [someSelected]);

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) => (prev.size === filtered.length ? new Set() : new Set(filteredIds)));
  }

  async function runBulk(fn: () => Promise<unknown>) {
    setBusy(true);
    await fn();
    setSelected(new Set());
    setBusy(false);
    router.refresh();
  }

  /**
   * The bulk path can celebrate *after* the fact — unlike the single-quote
   * conversion it doesn't redirect, so there's nothing to unmount the overlay.
   * Only a run that actually sold something gets the confetti; a selection the
   * server skipped (already sold in another tab) reports zero and stays quiet.
   */
  function bulkMarkSold() {
    if (openSelectedIds.length === 0) return;
    setBulkError(null);
    setSelling({ ids: openSelectedIds, index: 0, answers: [] });
  }

  /** One quote answered; ask about the next, or convert them all. */
  function soldAnswered(po: PurchaseOrderForm) {
    if (!selling) return;
    const answers = [...selling.answers, { id: selling.ids[selling.index], po }];
    if (selling.index + 1 < selling.ids.length) {
      setSelling({ ...selling, index: selling.index + 1, answers });
      return;
    }
    setSelling(null);
    void runBulk(async () => {
      const res = await bulkMarkQuotesSoldAction(answers);
      if (res?.count) setSoldCount(res.count);
      if (res?.errors?.length) setBulkError(`Not sold — ${res.errors.join('; ')}`);
    });
  }

  function bulkMarkLost() {
    if (openSelectedIds.length === 0) return;
    void runBulk(() => bulkMarkQuotesLostAction(openSelectedIds));
  }

  function bulkMarkAwaiting() {
    if (awaitableSelectedIds.length === 0) return;
    void runBulk(() => bulkMarkQuotesAwaitingResponseAction(awaitableSelectedIds));
  }

  function bulkDelete() {
    if (selectedIds.length === 0) return;
    if (
      confirm(
        `Delete ${selectedIds.length} quote${selectedIds.length === 1 ? '' : 's'}? This cannot be undone.`,
      )
    ) {
      void runBulk(() => bulkDeleteQuotesAction(selectedIds));
    }
  }

  return (
    <div>
      <WonCelebration
        open={soldCount > 0}
        headline={soldCount === 1 ? 'Sold!' : `${soldCount} quotes sold!`}
        onDone={() => setSoldCount(0)}
      />
      {selling && (
        <MarkSoldDialog
          // Keyed so each quote gets a fresh dialog rather than the last one's answers.
          key={selling.ids[selling.index]}
          quoteId={selling.ids[selling.index]}
          open
          step={{ index: selling.index + 1, total: selling.ids.length }}
          confirmLabel={
            selling.index + 1 < selling.ids.length
              ? 'Next quote →'
              : `Mark ${selling.ids.length} sold`
          }
          onCancel={() => setSelling(null)}
          onConfirm={soldAnswered}
        />
      )}
      {bulkError && (
        <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {bulkError}
        </p>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          className="input sm:w-72"
          placeholder="Search customer, project, quote #…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input sm:w-52"
          value={activeCategory}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter by category"
        >
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <p className="tnum text-sm text-brand-gray sm:ml-auto">
          <span className="font-semibold text-brand-ink">{filtered.length}</span> quotes ·{' '}
          <span className="font-semibold text-brand-ink">{money(total)}</span>
        </p>
      </div>

      {selected.size > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-brand-green/30 bg-brand-green/10 px-4 py-2.5">
          <span className="text-sm font-semibold text-brand-ink">
            {selected.size} selected
          </span>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <button
              className="btn-secondary text-sm disabled:opacity-50"
              onClick={bulkMarkSold}
              disabled={busy || openSelectedIds.length === 0}
              title={openSelectedIds.length === 0 ? 'Only undecided quotes can be marked sold' : undefined}
            >
              Mark Sold{openSelectedIds.length ? ` (${openSelectedIds.length})` : ''}
            </button>
            <button
              className="btn-secondary text-sm disabled:opacity-50"
              onClick={bulkMarkAwaiting}
              disabled={busy || awaitableSelectedIds.length === 0}
              title={awaitableSelectedIds.length === 0 ? 'Only open quotes can be marked awaiting response' : undefined}
            >
              Awaiting Response{awaitableSelectedIds.length ? ` (${awaitableSelectedIds.length})` : ''}
            </button>
            <button
              className="btn-secondary text-sm disabled:opacity-50"
              onClick={bulkMarkLost}
              disabled={busy || openSelectedIds.length === 0}
              title={openSelectedIds.length === 0 ? 'Only undecided quotes can be marked lost' : undefined}
            >
              Mark Lost{openSelectedIds.length ? ` (${openSelectedIds.length})` : ''}
            </button>
            <button
              className="btn-danger px-3 py-1.5 text-sm"
              onClick={bulkDelete}
              disabled={busy}
            >
              Delete
            </button>
            <button
              className="px-2 text-sm font-semibold text-brand-gray transition-colors duration-150 hover:text-brand-ink disabled:opacity-50"
              onClick={() => setSelected(new Set())}
              disabled={busy}
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title={quotes.length === 0 ? 'No quotes here yet' : 'No quotes match'}
          hint={
            quotes.length === 0
              ? 'Use “Create Quote” to start a new quote.'
              : 'Try a different search or category filter.'
          }
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b border-surface-line text-left">
                  <th className="w-10 px-4 py-2.5">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      className="h-4 w-4 cursor-pointer align-middle"
                      checked={allSelected}
                      onChange={toggleAll}
                      aria-label="Select all quotes"
                    />
                  </th>
                  {COLUMNS.map((col) => {
                    const active = sortKey === col.key;
                    return (
                      <th
                        key={col.key}
                        aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                        className={`eyebrow whitespace-nowrap px-4 py-2.5 ${
                          col.align === 'right' ? 'text-right' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSort(col.key)}
                          className={`inline-flex items-center gap-1 transition-colors duration-150 hover:text-brand-ink ${
                            active ? 'text-brand-ink' : ''
                          } ${col.align === 'right' ? 'flex-row-reverse' : ''}`}
                        >
                          {col.label}
                          {/* Only the sorted column carries an arrow — an
                              indicator on every column is just noise. */}
                          <span
                            aria-hidden
                            className={`text-[0.6rem] leading-none transition-opacity duration-150 ${
                              active ? 'opacity-100' : 'opacity-0'
                            }`}
                          >
                            {sortDir === 'asc' ? '▲' : '▼'}
                          </span>
                        </button>
                      </th>
                    );
                  })}
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {sorted.map((q) => (
                  <tr
                    key={q.id}
                    onClick={() => router.push(`/quotes/${q.id}/edit`)}
                    className={`cursor-pointer border-b border-surface-line transition-colors duration-100 last:border-0 ${
                      selected.has(q.id) ? 'bg-brand-green/[0.07]' : 'hover:bg-black/[0.02]'
                    }`}
                  >
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        className="h-4 w-4 cursor-pointer align-middle"
                        checked={selected.has(q.id)}
                        onChange={() => toggle(q.id)}
                        aria-label={`Select quote ${q.quote_number ?? q.customer}`}
                      />
                    </td>
                    <td className="tnum whitespace-nowrap px-4 py-3 font-medium text-brand-ink">
                      {q.quote_number ?? '—'}
                    </td>
                    <td className="px-4 py-3 font-semibold text-brand-ink">{q.customer}</td>
                    <td className="px-4 py-3 text-brand-gray">{q.project_name ?? '—'}</td>
                    <td className="px-4 py-3 text-brand-gray">{q.category ?? '—'}</td>
                    <td className="tnum whitespace-nowrap px-4 py-3 text-brand-gray">
                      {shortDate(q.date_received)}
                    </td>
                    <td className="tnum whitespace-nowrap px-4 py-3 text-right font-semibold text-brand-ink">
                      {money(q.bid_value)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-2 whitespace-nowrap">
                        <QuoteStatusBadge status={q.status} />
                        {/* A sold quote is half the story; the job it became
                            is the other half, one click on. */}
                        {q.project_id != null && (
                          <Link
                            href={jobHref(q.project_id, { from: 'quotes' })}
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs font-semibold text-brand-green-dark hover:underline"
                            title="Open the job this quote became"
                          >
                            Job →
                          </Link>
                        )}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <QuoteActions id={q.id} status={q.status} projectId={q.project_id} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
