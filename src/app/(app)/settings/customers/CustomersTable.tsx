'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { CustomerStatus } from '@/lib/types';
import {
  CUSTOMER_REGIONS,
  CUSTOMER_STATUS_LABELS,
  regionLabel,
  regionStyle,
} from '@/lib/customers';
import { shortDate } from '@/lib/format';
import { EmptyState } from '@/components/ui';
import { readListFilters, writeListFilters } from '@/lib/list-state';

/** One customer as the list reads it, flattened on the server. */
export interface CustomerRow {
  id: number;
  name: string;
  abbreviation: string | null;
  residential: boolean;
  out_of_town: boolean;
  region: string | null;
  city: string | null;
  state: string | null;
  status: CustomerStatus;
  main_contact: { name: string; email: string | null } | null;
  contact_count: number;
  quote_count: number;
  last_job: { quote_number: string | null; on_date: string } | null;
  last_quote: { quote_number: string | null; on_date: string } | null;
}

type SortKey =
  | 'name'
  | 'abbreviation'
  | 'main_contact'
  | 'city'
  | 'state'
  | 'region'
  | 'last_job'
  | 'last_quote'
  | 'contact_count'
  | 'quote_count'
  | 'status';
type SortDir = 'asc' | 'desc';

const COLUMNS: { key: SortKey; label: string; align?: 'right'; width?: string }[] = [
  { key: 'name', label: 'Customer', width: 'min-w-[12rem]' },
  { key: 'abbreviation', label: 'Abbr' },
  { key: 'main_contact', label: 'Main contact', width: 'min-w-[11rem]' },
  { key: 'city', label: 'City' },
  { key: 'state', label: 'State' },
  { key: 'region', label: 'Region' },
  { key: 'last_job', label: 'Last job done' },
  { key: 'last_quote', label: 'Last estimate' },
  { key: 'contact_count', label: 'Contacts', align: 'right' },
  { key: 'quote_count', label: 'Estimates', align: 'right' },
  { key: 'status', label: 'Status' },
];

/** The region chips in the order they read across the top. */
const REGION_FILTERS = ['Unassigned', ...CUSTOMER_REGIONS] as const;

const STATUS_OPTIONS: { key: string; label: string }[] = [
  { key: 'active', label: 'Active only' },
  { key: 'inactive', label: 'Inactive only' },
  { key: 'all', label: 'Active and inactive' },
];

/** Filters worth picking back up when the user returns from a customer. */
type SavedFilters = {
  search: string;
  region: string;
  status: string;
  sortKey: SortKey;
  sortDir: SortDir;
};

function isSortKey(v: unknown): v is SortKey {
  return COLUMNS.some((c) => c.key === v);
}

function text(a: string | null | undefined, b: string | null | undefined): number {
  // Empties sort last whichever way the column is pointing.
  const av = a ?? '';
  const bv = b ?? '';
  if (!av && !bv) return 0;
  if (!av) return 1;
  if (!bv) return -1;
  return av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
}

function date(a: string | null | undefined, b: string | null | undefined): number {
  // Chronological; a row with no date sorts last either way.
  const av = a ? Date.parse(a) : NaN;
  const bv = b ? Date.parse(b) : NaN;
  const an = Number.isNaN(av);
  const bn = Number.isNaN(bv);
  if (an && bn) return 0;
  if (an) return 1;
  if (bn) return -1;
  return av - bv;
}

function compare(a: CustomerRow, b: CustomerRow, key: SortKey): number {
  switch (key) {
    case 'contact_count':
      return a.contact_count - b.contact_count;
    case 'quote_count':
      return a.quote_count - b.quote_count;
    case 'main_contact':
      return text(a.main_contact?.name, b.main_contact?.name);
    case 'region':
      return text(a.region, b.region);
    case 'last_job':
      return date(a.last_job?.on_date, b.last_job?.on_date);
    case 'last_quote':
      return date(a.last_quote?.on_date, b.last_quote?.on_date);
    default:
      return text(a[key], b[key]);
  }
}

export function CustomersTable({ rows }: { rows: CustomerRow[] }) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState('all');
  const [status, setStatus] = useState('active');
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  // Search, filters and sort come back when the user returns from a customer.
  // Restored after mount rather than in the initial state so the server
  // markup still matches.
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    const saved = readListFilters<SavedFilters>('customers');
    if (saved) {
      if (typeof saved.search === 'string') setSearch(saved.search);
      if (typeof saved.region === 'string') setRegion(saved.region);
      if (typeof saved.status === 'string') setStatus(saved.status);
      if (isSortKey(saved.sortKey)) setSortKey(saved.sortKey);
      if (saved.sortDir === 'asc' || saved.sortDir === 'desc') setSortDir(saved.sortDir);
    }
    setRestored(true);
  }, []);

  useEffect(() => {
    if (!restored) return;
    writeListFilters<SavedFilters>('customers', { search, region, status, sortKey, sortDir });
  }, [restored, search, region, status, sortKey, sortDir]);

  // How many customers each region holds — of the whole list, not the filtered
  // one, so the chips read as a breakdown rather than moving as you type.
  const regionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      const label = regionLabel(r.region);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return counts;
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (status !== 'all' && r.status !== status) return false;
      if (region !== 'all' && regionLabel(r.region) !== region) return false;
      if (!q) return true;
      return [r.name, r.abbreviation, r.city, r.state, r.main_contact?.name, r.main_contact?.email]
        .filter((v): v is string => Boolean(v))
        .some((v) => v.toLowerCase().includes(q));
    });
  }, [rows, search, region, status]);

  const sorted = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const c = compare(a, b, sortKey);
      // Stable tiebreak by name, then id, so equal rows don't jump around.
      return c !== 0 ? c * dir : text(a.name, b.name) || a.id - b.id;
    });
  }, [filtered, sortKey, sortDir]);

  const filtersOn = search.trim() !== '' || region !== 'all' || status !== 'active';

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      // Counts and dates read best highest / most recent first; text A→Z.
      setSortDir(
        key === 'contact_count' || key === 'quote_count' || key === 'last_job' || key === 'last_quote'
          ? 'desc'
          : 'asc'
      );
    }
  }

  function clearFilters() {
    setSearch('');
    setRegion('all');
    setStatus('active');
  }

  return (
    <div>
      {/* Region chips: a breakdown of the list that doubles as its filter. */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {REGION_FILTERS.map((label) => {
          const n = regionCounts.get(label) ?? 0;
          const on = region === label;
          const style = regionStyle(label === 'Unassigned' ? null : label);
          return (
            <button
              key={label}
              type="button"
              onClick={() => setRegion(on ? 'all' : label)}
              aria-pressed={on}
              className={`badge tnum px-2.5 py-1 transition-colors duration-150 ${
                on ? style.chipOn : `${style.chip} hover:brightness-95`
              }`}
            >
              {label}: {n}
            </button>
          );
        })}
      </div>

      <div className="card mb-4 flex flex-wrap items-center gap-3 px-4 py-3">
        <input
          type="search"
          className="input sm:w-72"
          placeholder="Search customer, abbreviation, city, contact…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input sm:w-40"
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          aria-label="Filter by region"
        >
          <option value="all">All regions</option>
          {REGION_FILTERS.map((label) => (
            <option key={label} value={label}>
              {label}
            </option>
          ))}
        </select>
        <select
          className="input sm:w-44"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filter by status"
        >
          {STATUS_OPTIONS.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
        {filtersOn && (
          <button
            type="button"
            onClick={clearFilters}
            className="px-1 text-sm font-semibold text-brand-gray transition-colors duration-150 hover:text-brand-ink"
          >
            Clear
          </button>
        )}
        <p className="tnum text-sm text-brand-gray sm:ml-auto">
          <span className="font-semibold text-brand-ink">{filtered.length}</span>{' '}
          {filtered.length === 1 ? 'customer' : 'customers'}
        </p>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={rows.length === 0 ? 'No customers yet' : 'No customers match'}
          hint={
            rows.length === 0
              ? 'Add one with New Customer, or from the customer picker on a new quote.'
              : 'Try a different search or filter.'
          }
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px] text-sm">
              <thead>
                <tr className="border-b border-surface-line text-left">
                  {COLUMNS.map((col) => {
                    const active = sortKey === col.key;
                    return (
                      <th
                        key={col.key}
                        aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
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
                          {/* Only the sorted column carries an arrow. */}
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
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => {
                  const style = regionStyle(r.region);
                  const kind = r.residential ? 'Residential' : r.out_of_town ? 'Out of town' : null;
                  return (
                    <tr
                      key={r.id}
                      onClick={() => router.push(`/settings/customers/${r.id}`)}
                      className="cursor-pointer border-b border-surface-line transition-colors duration-100 last:border-0 hover:bg-black/[0.02]"
                    >
                      <td className="px-3 py-3 font-semibold text-brand-ink">{r.name}</td>
                      <td className="px-3 py-3 font-mono text-xs font-semibold tracking-wide text-brand-gray-dark">
                        {r.abbreviation ?? <span className="font-sans font-normal text-brand-gray">—</span>}
                      </td>
                      <td className="max-w-[16rem] px-3 py-3">
                        {r.main_contact ? (
                          <>
                            <span className="block truncate text-brand-ink" title={r.main_contact.name}>
                              {r.main_contact.name}
                            </span>
                            {r.main_contact.email && (
                              <span
                                className="mt-0.5 block truncate text-xs text-brand-gray"
                                title={r.main_contact.email}
                              >
                                {r.main_contact.email}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-brand-gray">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-brand-ink">{r.city ?? <Dash />}</td>
                      <td className="px-3 py-3 text-brand-ink">{r.state ?? <Dash />}</td>
                      <td className="px-3 py-3">
                        <span className={`badge ${style.chip}`}>{regionLabel(r.region)}</span>
                        {kind && <span className="mt-0.5 block text-xs text-brand-gray">{kind}</span>}
                      </td>
                      <td className="px-3 py-3">
                        <Activity entry={r.last_job} />
                      </td>
                      <td className="px-3 py-3">
                        <Activity entry={r.last_quote} />
                      </td>
                      <td className="tnum px-3 py-3 text-right text-brand-ink">{r.contact_count}</td>
                      <td className="tnum px-3 py-3 text-right text-brand-ink">{r.quote_count}</td>
                      <td className="px-3 py-3">
                        <CustomerStatusBadge status={r.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function Dash() {
  return <span className="text-brand-gray">—</span>;
}

/** A date with the quote number it belongs to underneath, or a dash. */
function Activity({ entry }: { entry: { quote_number: string | null; on_date: string } | null }) {
  if (!entry) return <Dash />;
  return (
    <>
      <span className="tnum block whitespace-nowrap text-brand-ink">{shortDate(entry.on_date)}</span>
      {entry.quote_number && (
        <span className="mt-0.5 block text-xs text-brand-gray">{entry.quote_number}</span>
      )}
    </>
  );
}

export function CustomerStatusBadge({ status }: { status: CustomerStatus }) {
  return (
    <span
      className={`badge ${
        status === 'active' ? 'bg-brand-green/15 text-brand-green-dark' : 'bg-brand-gray/10 text-brand-gray'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${status === 'active' ? 'bg-brand-green' : 'bg-brand-gray'}`} />
      {CUSTOMER_STATUS_LABELS[status]}
    </span>
  );
}
