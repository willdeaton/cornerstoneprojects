/*
 * ============================================================================
 *  QUOTE HISTORY — what changed between two saved versions of an estimate.
 *
 *  Every save of a quote that changed something writes a new row to
 *  quote_versions (see ./data `updateQuoteWithItems`), and that row carries a
 *  one-line summary and a field-by-field list of what moved. This module is
 *  the diff that produces both. It is pure — no React, no database — so the
 *  writer and any future reader describe a change the same way.
 *
 *  Two things are compared:
 *
 *  1. The header fields a person can type — the customer and contact, the
 *     job, the dates, the terms, the notes — plus the headline bid value,
 *     which is derived from the lines but is the number everybody watches.
 *  2. The line items, as three lists: the customer-facing lines, the
 *     internal worksheet rows, and the option lines. Items are matched as a
 *     multiset rather than by position, so reordering lines never reads as
 *     every line having changed; a line whose text survived but whose price
 *     moved is reported as one "changed" entry rather than a remove and an add.
 * ============================================================================
 */

import type { Quote, QuoteChange, QuoteLineItem, QuoteWithItems } from './types';
import { money, shortDate } from './format';
import { richTextToPlain } from './richtext';
import { shownAmount } from './quote-math';

type HeaderKey = keyof Pick<
  Quote,
  | 'quote_number'
  | 'customer'
  | 'customer_contact'
  | 'customer_email'
  | 'customer_phone'
  | 'customer_address'
  | 'project_name'
  | 'project_location'
  | 'category'
  | 'issue_date'
  | 'valid_until'
  | 'terms'
  | 'notes'
  | 'exclusions'
  | 'prepared_by'
  | 'internal_notes'
>;

/** The typed header fields, in the order the builder lays them out. */
const HEADER_FIELDS: { key: HeaderKey; label: string; kind: 'text' | 'date' | 'rich' }[] = [
  { key: 'quote_number', label: 'Quote #', kind: 'text' },
  { key: 'customer', label: 'Customer', kind: 'text' },
  { key: 'customer_contact', label: 'Contact', kind: 'text' },
  { key: 'customer_email', label: 'Contact email', kind: 'text' },
  { key: 'customer_phone', label: 'Contact phone', kind: 'text' },
  { key: 'customer_address', label: 'Customer address', kind: 'text' },
  { key: 'project_name', label: 'Project / Description', kind: 'text' },
  { key: 'project_location', label: 'Project location', kind: 'text' },
  { key: 'category', label: 'Category', kind: 'text' },
  { key: 'issue_date', label: 'Issue date', kind: 'date' },
  { key: 'valid_until', label: 'Valid until', kind: 'date' },
  { key: 'terms', label: 'Terms', kind: 'rich' },
  { key: 'notes', label: 'Notes', kind: 'rich' },
  { key: 'exclusions', label: 'Exclusions', kind: 'rich' },
  { key: 'prepared_by', label: 'Prepared by', kind: 'text' },
  { key: 'internal_notes', label: 'Internal notes', kind: 'text' },
];

/** Blank and absent are the same thing for a typed field. */
function text(v: string | null | undefined): string | null {
  const t = (v ?? '').toString().trim();
  return t === '' ? null : t;
}

/** A date as stored — 'YYYY-MM-DD', or the date part of a timestamp. */
function isoDay(v: string | null | undefined): string | null {
  const t = text(v);
  if (!t) return null;
  return t.slice(0, 10);
}

/** Long free text is clipped in the history; the snapshot has the rest. */
function clip(v: string, max = 140): string {
  const one = v.replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
}

/** Money compared and carried as whole cents, so a float never decides this. */
function cents(n: number | null | undefined): number {
  return Math.round(Number(n ?? 0) * 100);
}

/* ------------------------------------------------------------ Line items */

type ItemGroup = 'display' | 'pricing' | 'alternate';

const GROUP_LABELS: Record<ItemGroup, { one: string; many: string }> = {
  display: { one: 'line item', many: 'line items' },
  pricing: { one: 'worksheet row', many: 'worksheet rows' },
  alternate: { one: 'option line', many: 'option lines' },
};

/** Rows without a kind predate the split and were customer-facing. */
function groupOf(li: QuoteLineItem): ItemGroup {
  return li.kind === 'pricing' ? 'pricing' : li.kind === 'alternate' ? 'alternate' : 'display';
}

/** A line as one comparable value: everything a save can change about it. */
interface ItemView {
  group: ItemGroup;
  description: string;
  /** The whole line, so two lines are equal exactly when nothing differs. */
  key: string;
  /** How the line reads in the history: "[Option A] Corridor flooring · $12,000". */
  label: string;
}

function viewItem(li: QuoteLineItem): ItemView {
  const group = groupOf(li);
  const description = richTextToPlain(li.description).trim();
  const amount =
    group === 'pricing'
      ? Number(li.quantity ?? 0) * Number(li.unit_price ?? 0)
      : shownAmount(li);
  const option = group === 'alternate' ? text(li.option_group) : null;
  const key = [
    group,
    description.toLowerCase(),
    cents(li.quantity),
    text(li.unit)?.toLowerCase() ?? '',
    cents(li.unit_price),
    li.amount == null ? '' : cents(li.amount),
    Math.round(Number(li.markup_rate ?? 0) * 10000),
    text(li.cost_type)?.toLowerCase() ?? '',
    option?.toLowerCase() ?? '',
  ].join('|');
  const bits: string[] = [];
  if (option) bits.push(`[${option}]`);
  bits.push(clip(description || '(no description)', 80));
  if (group === 'pricing') {
    const qty = Number(li.quantity ?? 0);
    const unit = text(li.unit);
    bits.push(`· ${qty}${unit ? ` ${unit}` : ''} × ${money(Number(li.unit_price ?? 0), { cents: true })}`);
  } else {
    bits.push(`· ${money(amount, { cents: true })}`);
  }
  return { group, description, key, label: bits.join(' ') };
}

interface GroupDiff {
  group: ItemGroup;
  added: ItemView[];
  removed: ItemView[];
  /** A line whose text survived but whose figures moved, or one swapped for another. */
  changed: { from: ItemView; to: ItemView }[];
  /** Same lines, different order, nothing else. */
  reordered: boolean;
}

/**
 * Multiset difference of one group's lines. Lines equal in every field cancel
 * out whatever position they sit at; what is left is paired up — first by
 * matching text (a price change), then in order (a line rewritten in place) —
 * and the remainder is what was added or removed outright.
 */
function diffGroup(group: ItemGroup, before: ItemView[], after: ItemView[]): GroupDiff {
  const pool = new Map<string, ItemView[]>();
  for (const b of before) {
    const list = pool.get(b.key) ?? [];
    list.push(b);
    pool.set(b.key, list);
  }
  const added: ItemView[] = [];
  for (const a of after) {
    const list = pool.get(a.key);
    if (list && list.length > 0) list.pop();
    else added.push(a);
  }
  const removed: ItemView[] = [];
  for (const list of pool.values()) removed.push(...list);

  const changed: { from: ItemView; to: ItemView }[] = [];
  // A line that kept its text and moved its figures is one change, not two.
  for (let i = removed.length - 1; i >= 0; i--) {
    const r = removed[i];
    const j = added.findIndex(
      (a) => a.description.toLowerCase() === r.description.toLowerCase() && a.description !== ''
    );
    if (j >= 0) {
      changed.push({ from: r, to: added[j] });
      added.splice(j, 1);
      removed.splice(i, 1);
    }
  }
  // Whatever is left pairs off in order: a line retyped in place reads as a
  // change rather than as one line gone and an unrelated one arriving.
  while (removed.length > 0 && added.length > 0) {
    changed.push({ from: removed.shift()!, to: added.shift()! });
  }
  changed.reverse();

  const reordered =
    added.length === 0 &&
    removed.length === 0 &&
    changed.length === 0 &&
    before.length === after.length &&
    before.some((b, i) => b.key !== after[i].key);

  return { group, added, removed, changed, reordered };
}

/* -------------------------------------------------------------- The diff */

export interface QuoteVersionDiff {
  /** One line for the history list: "Total $50,000 → $52,000 · 1 line item added". */
  summary: string;
  /** The same thing field by field, for the expanded row. */
  changes: QuoteChange[];
}

/** Whether anything at all differs — a save of an untouched form writes no version. */
export function quoteVersionsDiffer(before: QuoteWithItems, after: QuoteWithItems): boolean {
  return diffQuoteVersions(before, after).changes.length > 0;
}

/**
 * Describe how `after` differs from `before`. Deterministic and ordered the
 * way the builder is: the total, then the lines, then the header fields.
 */
export function diffQuoteVersions(before: QuoteWithItems, after: QuoteWithItems): QuoteVersionDiff {
  const changes: QuoteChange[] = [];
  const summaryBits: string[] = [];

  // The headline first: it is the number the pipeline, the dashboard and the
  // customer all read, and a history line that led with "Terms changed" when
  // the price moved would be burying the lede.
  if (cents(before.bid_value) !== cents(after.bid_value)) {
    const from = money(Number(before.bid_value ?? 0), { cents: true });
    const to = money(Number(after.bid_value ?? 0), { cents: true });
    changes.push({ label: 'Total', from, to });
    summaryBits.push(`Total ${from} → ${to}`);
  }

  // Lines, group by group.
  const groups: ItemGroup[] = ['display', 'alternate', 'pricing'];
  const beforeViews = (before.line_items ?? []).map(viewItem);
  const afterViews = (after.line_items ?? []).map(viewItem);
  for (const group of groups) {
    const d = diffGroup(
      group,
      beforeViews.filter((v) => v.group === group),
      afterViews.filter((v) => v.group === group)
    );
    const names = GROUP_LABELS[group];
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
    for (const c of d.changed) changes.push({ label: `${cap(names.one)} changed`, from: c.from.label, to: c.to.label });
    for (const a of d.added) changes.push({ label: `${cap(names.one)} added`, from: null, to: a.label });
    for (const r of d.removed) changes.push({ label: `${cap(names.one)} removed`, from: r.label, to: null });
    if (d.reordered) changes.push({ label: `${cap(names.many)} reordered`, from: null, to: null });

    const counts: string[] = [];
    if (d.added.length) counts.push(`${d.added.length} added`);
    if (d.changed.length) counts.push(`${d.changed.length} changed`);
    if (d.removed.length) counts.push(`${d.removed.length} removed`);
    if (counts.length) {
      const n = d.added.length + d.changed.length + d.removed.length;
      summaryBits.push(`${n === 1 ? names.one : names.many}: ${counts.join(', ')}`);
    } else if (d.reordered) {
      summaryBits.push(`${names.many} reordered`);
    }
  }

  // Then the header, in builder order.
  const headerLabels: string[] = [];
  for (const f of HEADER_FIELDS) {
    let from: string | null;
    let to: string | null;
    if (f.kind === 'date') {
      const a = isoDay(before[f.key]);
      const b = isoDay(after[f.key]);
      if (a === b) continue;
      from = a ? shortDate(a) : null;
      to = b ? shortDate(b) : null;
    } else if (f.kind === 'rich') {
      const a = text(richTextToPlain(before[f.key]));
      const b = text(richTextToPlain(after[f.key]));
      if (a === b) continue;
      from = a ? clip(a) : null;
      to = b ? clip(b) : null;
    } else {
      const a = text(before[f.key]);
      const b = text(after[f.key]);
      if (a === b) continue;
      from = a ? clip(a) : null;
      to = b ? clip(b) : null;
    }
    changes.push({ label: f.label, from, to });
    headerLabels.push(f.label);
  }
  if (headerLabels.length) {
    summaryBits.push(
      headerLabels.length <= 3
        ? `${headerLabels.join(', ')} changed`
        : `${headerLabels.slice(0, 2).join(', ')} and ${headerLabels.length - 2} other fields changed`
    );
  }

  return { summary: summaryBits.join(' · '), changes };
}
