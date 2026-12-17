'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import {
  updateQuoteStatus,
  deleteQuote,
  convertQuoteToProject,
  createQuoteWithItems,
  updateQuoteWithItems,
  getQuote,
  getQuoteWithItems,
  getCustomerByName,
  getContact,
  listCustomersWithContacts,
  nextAvailableQuoteNumber,
  quoteNumberExists,
} from '@/lib/data';
import {
  quoteUndecided,
  type CustomerWithContacts,
  type PurchaseOrderDetails,
  type Quote,
  type QuoteDocInput,
} from '@/lib/types';
import {
  parsePurchaseOrderForm,
  withBillingContact,
  type PurchaseOrderForm,
} from '@/lib/purchase-order';
import { isRichTextEmpty, sanitizeRichText } from '@/lib/richtext';
import { quoteNumberBase } from '@/lib/quote-number';
import { addDays, today } from '@/lib/schedule-math';
import { safeListHref } from '@/lib/list-state';
import { queueNewProjectDigest } from '@/lib/email/digest-queue';
import { quoteSyncStateAction } from './quote-sync';

async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  // Employees are time-clock-only — they may never touch quotes.
  if (user.role === 'employee') throw new Error('Not authorized.');
  return user;
}

/**
 * The quote number to use for a customer code and issue date — `XXXMMDDYY`,
 * with `-2`, `-3`, … appended if that number is already taken (a second quote
 * for the same customer on the same day). Returns `null` when the customer has
 * no abbreviation or the date is missing, in which case the builder leaves the
 * field for the user to fill in.
 *
 * `quoteId` is the quote being edited, so its own number isn't counted as taken.
 */
export async function suggestQuoteNumberAction(
  abbreviation: string | null,
  issueDate: string | null,
  quoteId?: number
): Promise<{ number: string | null }> {
  await requireUser();
  const base = quoteNumberBase(abbreviation, issueDate);
  if (!base) return { number: null };
  return { number: await nextAvailableQuoteNumber(base, quoteId) };
}

/** Where the builder lands after a save — see `createQuoteDocAction`. */
export type AfterSave = 'pdf' | 'list' | 'stay' | 'new';

/**
 * The href a save of quote `id` redirects to. `'new'` opens a blank builder:
 * the `from` parameter is only there to key the New Quote page's form, so the
 * builder remounts empty instead of keeping the quote that was just saved.
 */
function afterHref(id: number, after: Exclude<AfterSave, 'stay'>, returnTo?: string): string {
  if (after === 'pdf') return `/quotes/${id}/print`;
  if (after === 'new') return `/quotes/new?from=${id}`;
  return safeListHref(returnTo, '/quotes');
}

/**
 * Create a quote document. `after` controls where the user lands: `'pdf'`
 * opens the printable page, `'list'` returns to the quotes list, `'new'` opens
 * a blank builder for the next quote, and `'stay'` returns `{ ok: true, id, … }`
 * instead of redirecting so the builder can move to the new quote's edit page
 * without leaving the form.
 *
 * `returnTo` is the list URL the builder was opened from, so `'list'` comes
 * back to that tab rather than the default one. Ignored unless it is a plain
 * `/quotes` path.
 *
 * A `'stay'` return also carries `saved` — how many line items actually reached
 * the database — so the builder can tell a clean save from one that quietly
 * stored less than the screen shows.
 */
export async function createQuoteDocAction(
  input: QuoteDocInput,
  after: AfterSave = 'pdf',
  returnTo?: string
) {
  const user = await requireUser();
  if (!input.customer?.trim()) return { error: 'Customer is required.' };
  if (!input.customer_contact?.trim()) return { error: 'Contact is required.' };
  if (!input.quote_number?.trim()) return { error: 'Quote # is required.' };
  if (!input.project_name?.trim()) return { error: 'Project / Description is required.' };
  const doc = sanitizeDoc(input);
  const { id, saved } = await createQuoteWithItems(doc, { changed_by: user.id });
  revalidatePath('/quotes');
  revalidatePath('/dashboard');
  if (after === 'stay') return { ok: true, id, saved, sent: doc.items.length };
  redirect(afterHref(id, after, returnTo));
}

/**
 * Update an existing quote document. `after` controls where the user lands:
 * `'pdf'` opens the printable page, `'list'` returns to the quotes list (see
 * `returnTo` above), `'new'` opens a blank builder, and `'stay'` keeps them on the edit page (returning
 * `{ ok: true, saved, sent }` instead of redirecting) so a plain Save can
 * persist without leaving the form — and so the builder can check that every
 * line it sent was actually stored.
 *
 * One case overrides `after` entirely. A quote that has already been marked
 * **Sold** has a job downstream carrying its figures, and revising it is the
 * only way the two can come to disagree. When that happens the save lands but
 * the redirect does not: the difference comes back as `sync`, along with the
 * `next` href the save was headed for, so the builder can put the revision to
 * the user before navigating away from the one screen that knows about it.
 * Quotes that were never sold are untouched by any of this.
 */
export async function updateQuoteDocAction(
  id: number,
  input: QuoteDocInput,
  after: AfterSave = 'pdf',
  returnTo?: string
) {
  const user = await requireUser();
  if (!input.customer?.trim()) return { error: 'Customer is required.' };
  if (!input.customer_contact?.trim()) return { error: 'Contact is required.' };
  if (!input.project_name?.trim()) return { error: 'Project / Description is required.' };
  const doc = sanitizeDoc(input);
  const { saved } = await updateQuoteWithItems(id, doc, { changed_by: user.id });
  revalidatePath('/quotes');
  revalidatePath('/dashboard');
  revalidatePath(`/quotes/${id}/print`);
  // The edit page carries the quote's change history, and this save may have
  // just added a version to it.
  revalidatePath(`/quotes/${id}/edit`);

  const next = after === 'stay' ? null : afterHref(id, after, returnTo);
  // Null on a quote that was never sold, or whose job already agrees with it.
  const sync = await quoteSyncStateAction(id);
  if (sync) return { ok: true, saved, sent: doc.items.length, sync, next };

  if (next === null) return { ok: true, saved, sent: doc.items.length };
  redirect(next);
}

/**
 * Copy a quote into a brand-new open quote and return the new quote's id.
 *
 * Everything the user typed comes across — customer and contact details, the
 * job description, every worksheet, base and option line, terms, notes,
 * exclusions, tax and markup — but the copy is a new estimate, not a snapshot: it is issued
 * today (Valid Until moves with it, 60 days out like any new quote), it starts
 * as Open regardless of what the original became, and it carries its own
 * quote number.
 *
 * The number is generated the same way a new quote's is: the customer's code
 * plus today's date, made unique with `-2`, `-3`, … if that number is already
 * taken. A quote whose customer has no code falls back to the original number
 * with the same suffix (`ABC123-2`), so the copy is still distinguishable from
 * its source. Only a quote with no number at all leaves the copy's blank for
 * the user to fill in.
 *
 * Supporting files are not copied — they belong to the original quote.
 */
export async function duplicateQuoteAction(id: number) {
  const user = await requireUser();
  const source = await getQuoteWithItems(id);
  if (!source) return { error: 'That quote no longer exists.' };

  const issueDate = today();
  const customer = await getCustomerByName(source.customer);
  const base =
    quoteNumberBase(customer?.abbreviation, issueDate) ??
    (await fallbackNumberBase(source.quote_number));
  const quote_number = base ? await nextAvailableQuoteNumber(base) : null;

  const doc = sanitizeDoc({
    quote_number,
    customer: source.customer,
    customer_contact: source.customer_contact,
    customer_email: source.customer_email,
    customer_phone: source.customer_phone,
    customer_address: source.customer_address,
    project_name: source.project_name,
    project_location: source.project_location,
    category: source.category,
    issue_date: issueDate,
    valid_until: addDays(issueDate, 60),
    tax_rate: Number(source.tax_rate ?? 0),
    markup_rate: Number(source.markup_rate ?? 0),
    terms: source.terms,
    notes: source.notes,
    prepared_by: source.prepared_by,
    internal_notes: source.internal_notes,
    exclusions: source.exclusions,
    items: source.line_items.map((it) => ({
      kind: it.kind,
      description: it.description,
      quantity: Number(it.quantity ?? 0),
      unit: it.unit,
      unit_price: Number(it.unit_price ?? 0),
      amount: it.amount == null ? null : Number(it.amount),
      markup_rate: Number(it.markup_rate ?? 0),
      cost_type: it.cost_type,
      option_group: it.option_group,
    })),
  });
  const { id: newId } = await createQuoteWithItems(doc, { changed_by: user.id });
  revalidatePath('/quotes');
  revalidatePath('/dashboard');
  return { ok: true as const, id: newId, quote_number };
}

/**
 * The stem to number a copy from when the customer has no code. Normally the
 * original's own number, so the copy becomes `Q-2602-2`. A copy of a copy
 * (`Q-2602-2`) is traced back to its stem first, so it becomes `Q-2602-3`
 * rather than `Q-2602-2-2` — but only when that stem is a real quote number,
 * since a hand-typed `Q-2602` ends in digits too and must not be cut to `Q`.
 * Null when the original has no number at all.
 */
async function fallbackNumberBase(quoteNumber: string | null): Promise<string | null> {
  const trimmed = (quoteNumber ?? '').trim();
  if (!trimmed) return null;
  const stem = trimmed.replace(/-\d+$/, '');
  if (stem && stem !== trimmed && (await quoteNumberExists(stem))) return stem;
  return trimmed;
}

/** Trim strings, coerce numbers, and drop blank line items before persisting. */
function sanitizeDoc(input: QuoteDocInput): QuoteDocInput {
  const clean = (v: string | null | undefined) => {
    const t = (v ?? '').toString().trim();
    return t === '' ? null : t;
  };
  return {
    quote_number: clean(input.quote_number),
    customer: input.customer.trim(),
    customer_contact: clean(input.customer_contact),
    customer_email: clean(input.customer_email),
    customer_phone: clean(input.customer_phone),
    customer_address: clean(input.customer_address),
    project_name: clean(input.project_name),
    project_location: clean(input.project_location),
    category: clean(input.category),
    issue_date: clean(input.issue_date),
    valid_until: clean(input.valid_until),
    tax_rate: Number.isFinite(input.tax_rate) ? Math.max(0, input.tax_rate) : 0,
    markup_rate: Number.isFinite(input.markup_rate) ? Math.max(0, input.markup_rate) : 0,
    terms: clean(input.terms),
    notes: clean(input.notes),
    prepared_by: clean(input.prepared_by),
    internal_notes: clean(input.internal_notes),
    // Rich text like a line item's description, and held to the same allowlist
    // on the way in — the PDF renders it as markup, so nothing else may get in.
    exclusions: isRichTextEmpty(input.exclusions) ? null : sanitizeRichText(input.exclusions),
    items: (input.items ?? [])
      // Blank rows are dropped — except a priced option line, which is still
      // worth keeping even if its description was left empty.
      .filter(
        (it) =>
          (it.description ?? '').trim() !== '' ||
          (it.kind === 'alternate' && it.amount != null && Number.isFinite(it.amount))
      )
      .map((it) => {
        const kind =
          it.kind === 'pricing'
            ? ('pricing' as const)
            : it.kind === 'alternate'
              ? ('alternate' as const)
              : ('display' as const);
        return {
          kind,
          description: (it.description ?? '').trim(),
          quantity: Number.isFinite(it.quantity) ? it.quantity : 0,
          unit: clean(it.unit),
          unit_price: Number.isFinite(it.unit_price) ? it.unit_price : 0,
          amount: it.amount != null && Number.isFinite(it.amount) ? it.amount : null,
          markup_rate: Number.isFinite(it.markup_rate) ? Math.max(0, it.markup_rate) : 0,
          cost_type: clean(it.cost_type),
          // A group name only means something on an option line; `clean` maps ''
          // to null so a blank name can't become a distinct grouping key.
          option_group: kind === 'alternate' ? clean(it.option_group) : null,
        };
      }),
  };
}

export async function markQuoteLostAction(id: number) {
  await requireUser();
  await updateQuoteStatus(id, 'lost');
  revalidatePath('/quotes');
  revalidatePath('/dashboard');
}

/**
 * The quote has gone out to the customer and is waiting on their answer. Only
 * an open quote can move here: a sold or lost quote has already been decided,
 * and the route back for those is Reopen.
 */
export async function markQuoteAwaitingResponseAction(id: number) {
  await requireUser();
  const quote = await getQuote(id);
  if (!quote) return { error: 'That quote no longer exists.' };
  if (quote.status !== 'open') {
    return { error: 'Only an open quote can be marked awaiting response.' };
  }
  await updateQuoteStatus(id, 'awaiting_response');
  revalidatePath('/quotes');
  revalidatePath('/dashboard');
}

export async function reopenQuoteAction(id: number) {
  await requireUser();
  await updateQuoteStatus(id, 'open');
  revalidatePath('/quotes');
  revalidatePath('/dashboard');
}

export async function deleteQuoteAction(id: number) {
  await requireUser();
  await deleteQuote(id);
  revalidatePath('/quotes');
  revalidatePath('/dashboard');
}

/* ------------------------------------------------------- Marking a quote sold */

/**
 * What the sale dialog needs to ask the PO question: the quote it is about,
 * and the customer's contacts to pick a billing contact from. `customer` is
 * null when the quote names a customer that was never saved to the list — the
 * dialog then takes the contact typed in instead.
 */
export interface SoldDialogContext {
  quote: Pick<Quote, 'id' | 'quote_number' | 'customer' | 'project_name' | 'bid_value' | 'status'>;
  customer: CustomerWithContacts | null;
}

export async function soldDialogContextAction(id: number): Promise<SoldDialogContext | null> {
  await requireUser();
  const quote = await getQuote(id);
  if (!quote) return null;
  const norm = (v: string) => v.trim().toLowerCase();
  const customers = await listCustomersWithContacts();
  const customer = customers.find((c) => norm(c.name) === norm(quote.customer)) ?? null;
  return {
    quote: {
      id: quote.id,
      quote_number: quote.quote_number,
      customer: quote.customer,
      project_name: quote.project_name,
      bid_value: quote.bid_value,
      status: quote.status,
    },
    customer,
  };
}

/**
 * The PO answer as the dialog sends it, checked and filled in: a contact
 * picked from the list is copied from its record rather than from whatever
 * name travelled with the id. Returns the error to show, or the details to
 * write with the job.
 */
async function resolvePurchaseOrder(
  input: PurchaseOrderForm
): Promise<{ details: PurchaseOrderDetails } | { error: string }> {
  const parsed = parsePurchaseOrderForm(input);
  if (!parsed.ok) return { error: parsed.error };
  let details = parsed.details;
  if (details.po_status === 'none' && details.billing_contact_id != null) {
    const contact = await getContact(details.billing_contact_id);
    if (!contact) return { error: 'That contact no longer exists — pick another.' };
    details = withBillingContact(details, contact);
  }
  return { details };
}

/**
 * Convert a quote into a sold project and jump to it.
 *
 * `po` is the answer to the PO question the sale dialog asks — received (with
 * the number), on its way, or not needed with a contact to bill instead — and
 * it is written with the job in one transaction. It is required: a job that
 * leaves here without an answer is the job the billing desk later finds with
 * nothing on file.
 *
 * Guarded on the quote still being undecided (open or awaiting response), the
 * same way the bulk action is. The menu only offers this on such a quote, but a
 * quote can be reopened and sold again — and a second conversion would leave
 * two jobs, two schedules and two billing records behind one quote, with
 * nothing downstream able to say which of them the quote is the source of.
 */
export async function convertQuoteAction(id: number, po: PurchaseOrderForm) {
  await requireUser();
  const quote = await getQuote(id);
  if (!quote) return { error: 'That quote no longer exists.' };
  if (!quoteUndecided(quote.status)) {
    return { error: 'That quote has already been marked sold or lost. Reopen it first.' };
  }
  const resolved = await resolvePurchaseOrder(po);
  if ('error' in resolved) return { error: resolved.error };
  const projectId = await convertQuoteToProject(id, resolved.details);
  // Queue it for the daily sold-work digest; must not block the conversion.
  if (projectId) await queueNewProjectDigest(projectId);
  revalidatePath('/quotes');
  revalidatePath('/projects');
  revalidatePath('/dashboard');
  if (projectId) redirect(`/projects/${projectId}`);
}

/* --------------------------------------------------------- Bulk quote actions */

/** Delete several quotes at once. */
export async function bulkDeleteQuotesAction(ids: number[]) {
  await requireUser();
  for (const id of ids) await deleteQuote(id);
  revalidatePath('/quotes');
  revalidatePath('/dashboard');
  return { count: ids.length };
}

/** Mark several undecided quotes as lost. Already-decided quotes are skipped. */
export async function bulkMarkQuotesLostAction(ids: number[]) {
  await requireUser();
  let count = 0;
  for (const id of ids) {
    const quote = await getQuote(id);
    if (quote && quoteUndecided(quote.status)) {
      await updateQuoteStatus(id, 'lost');
      count++;
    }
  }
  revalidatePath('/quotes');
  revalidatePath('/dashboard');
  return { count };
}

/** Mark several open quotes as awaiting the customer's response. Others are skipped. */
export async function bulkMarkQuotesAwaitingResponseAction(ids: number[]) {
  await requireUser();
  let count = 0;
  for (const id of ids) {
    const quote = await getQuote(id);
    if (quote && quote.status === 'open') {
      await updateQuoteStatus(id, 'awaiting_response');
      count++;
    }
  }
  revalidatePath('/quotes');
  revalidatePath('/dashboard');
  return { count };
}

/**
 * Mark several undecided quotes as sold, converting each into a project. Each
 * entry carries its own PO answer — the table asks the question one quote at a
 * time before calling this. Quotes already sold or lost are skipped so we
 * never create a duplicate project; an entry whose PO answer doesn't hold up
 * is skipped too and named in `errors`, rather than sold with nothing on file.
 */
export async function bulkMarkQuotesSoldAction(
  entries: { id: number; po: PurchaseOrderForm }[]
): Promise<{ count: number; errors: string[] }> {
  await requireUser();
  let count = 0;
  const errors: string[] = [];
  for (const { id, po } of entries) {
    const quote = await getQuote(id);
    if (!quote || !quoteUndecided(quote.status)) continue;
    const resolved = await resolvePurchaseOrder(po);
    if ('error' in resolved) {
      errors.push(`${quote.quote_number ?? quote.customer}: ${resolved.error}`);
      continue;
    }
    const projectId = await convertQuoteToProject(id, resolved.details);
    // One digest line per converted quote — they all land in one email.
    if (projectId) await queueNewProjectDigest(projectId);
    count++;
  }
  revalidatePath('/quotes');
  revalidatePath('/projects');
  revalidatePath('/dashboard');
  return { count, errors };
}
