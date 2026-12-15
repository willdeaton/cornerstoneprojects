'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import {
  setProjectBillingHold,
  setProjectBillingClosed,
  markProjectBilling,
  setProjectPurchaseOrder,
  listProjectInvoices,
  setInvoiceFile,
  deleteInvoiceFile,
  invoiceBelongsToProject,
  getProject,
  getContact,
  getCustomerByName,
  listCustomersWithContacts,
  recordProjectValueChange,
  listProjectValueChanges,
  getQuoteWithItems,
} from '@/lib/data';
import {
  parsePurchaseOrderForm,
  withBillingContact,
  type PurchaseOrderForm,
} from '@/lib/purchase-order';
import {
  billingSummary,
  tallyInvoices,
  originalContractValue,
  CONTRACT_LOCK_REASON,
  type BillingSummary,
} from '@/lib/billing';
import { money } from '@/lib/format';
import { blockTotals, groupQuoteLines, shownAmount } from '@/lib/quote-math';
import { sniffUpload, UPLOAD_REFUSED } from '@/lib/upload-types';
import { recordAudit } from '@/lib/audit';
import type { CustomerContact, ProjectInvoiceWithFile, ProjectValueChange } from '@/lib/types';

/**
 * The billing desk. Only admins and managers get here — the A/R on every job
 * is not something an employee has any business seeing, which is the same line
 * Settings draws.
 */
async function requireBiller() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'admin' && user.role !== 'manager') throw new Error('Not authorized.');
  return user;
}

/** Every view a billing change can show up in. */
function revalidateBilling(projectId: number) {
  revalidatePath('/billing');
  revalidatePath(`/projects/${projectId}`, 'layout');
  revalidatePath('/projects');
  // The dashboard counts invoiced work too, so a mark made here shows up there.
  revalidatePath('/dashboard');
}

/** One customer-facing line of the quote a job was sold on, as the customer saw it. */
export interface ProposalLine {
  id: number;
  description: string;
  quantity: number;
  unit: string | null;
  /** The line's price as printed on the quote — its amount grown by its own markup. */
  amount: number;
}

/**
 * The proposal behind a job, for writing its invoice from: the quote's
 * customer-facing lines and their total, plus any pricing options it carried.
 * Null when the job has no quote on file.
 */
export interface ProposalLines {
  quoteId: number;
  quoteNumber: string | null;
  base: ProposalLine[];
  total: number;
  options: { name: string; rows: ProposalLine[]; total: number }[];
}

/**
 * The proposal for one job, read fresh when the billing desk opens it beside
 * the invoice being written. The internal pricing worksheet is left out — what
 * is being invoiced is what the customer agreed to, which is the printed lines.
 */
export async function listProposalLinesAction(projectId: number): Promise<ProposalLines | null> {
  await requireBiller();
  const project = await getProject(projectId);
  if (!project?.quote_id) return null;
  const quote = await getQuoteWithItems(project.quote_id);
  if (!quote) return null;
  const line = (it: (typeof quote.line_items)[number]): ProposalLine => ({
    id: it.id,
    description: it.description,
    quantity: it.quantity,
    unit: it.unit,
    amount: shownAmount(it),
  });
  const { base, groups } = groupQuoteLines(quote.line_items);
  return {
    quoteId: quote.id,
    quoteNumber: quote.quote_number,
    base: base.map(line),
    total: blockTotals(base).total,
    options: groups.map((g) => ({
      name: g.name || g.rows[0]?.description || 'Option',
      rows: g.rows.map(line),
      total: blockTotals(g.rows).total,
    })),
  };
}

/**
 * One job's invoice ledger, for the billing desk to open a job's billing
 * without leaving the page.
 *
 * The desk loads these a job at a time, on the row being expanded, rather than
 * every invoice on every completed job up front — the page stays the size of
 * the queue however many years of paperwork are behind it.
 */
export async function listJobInvoicesAction(
  projectId: number
): Promise<ProjectInvoiceWithFile[]> {
  await requireBiller();
  return listProjectInvoices(projectId);
}

/**
 * Mark a job billed, or billed and paid, without entering any invoice detail.
 *
 * Plenty of work is invoiced and collected outside this app, and making
 * somebody type an invoice number, a PO and a send date just to get a finished
 * job off the desk is how a billing queue stops being trusted. So this marks
 * every invoice on the job sent (and paid, when asked), and raises one for the
 * contract value when the job has nothing on it at all.
 *
 * It is deliberately not a separate "billed anyway" flag: what it writes is an
 * ordinary invoice row, which is why the stage, the aging and every total
 * follow from it with no special case anywhere — and why it is undone by
 * editing the row in the ledger like any other.
 */
export async function markBillingAction(
  projectId: number,
  mark: 'billed' | 'paid'
): Promise<{ error?: string }> {
  await requireBiller();
  const touched = await markProjectBilling(projectId, mark === 'paid');
  if (touched === 0) return { error: 'That job no longer exists.' };
  revalidateBilling(projectId);
  return {};
}

/**
 * Park a job's billing, or put it back in the queue. A hold has to say why:
 * the whole point is that the next person through the queue knows why nobody
 * is chasing this one, so an empty reason is rejected rather than saved.
 */
export async function setBillingHoldAction(
  projectId: number,
  hold: boolean,
  reason: string
): Promise<{ error?: string }> {
  await requireBiller();
  const trimmed = reason.trim();
  if (hold && !trimmed) return { error: 'Say why billing is on hold.' };
  await setProjectBillingHold(projectId, hold, trimmed || null);
  revalidateBilling(projectId);
  return {};
}

/**
 * Sign a job off the billing desk, or reopen it. Closing is deliberately
 * allowed whatever the invoices say — a no-charge job closes with nothing
 * raised, and a written-off balance still needs to leave the queue — so the
 * page warns about an outstanding balance rather than blocking the close.
 */
export async function setBillingClosedAction(
  projectId: number,
  closed: boolean
): Promise<{ error?: string }> {
  const user = await requireBiller();
  await setProjectBillingClosed(projectId, closed, closed ? user.id : null);
  revalidateBilling(projectId);
  return {};
}

/* ------------------------------------------------- The customer's PO */

/**
 * Who a job could bill to when there is no PO: the contacts of the customer
 * it was sold to. Loaded when the PO card opens for editing rather than
 * shipped with every row of the billing desk. `customer_id` is null when the
 * job names a customer that was never saved to the list; the card then takes
 * a typed contact instead.
 */
export async function billingContactOptionsAction(
  projectId: number
): Promise<{ customer_id: number | null; contacts: CustomerContact[] }> {
  await requireBiller();
  const project = await getProject(projectId);
  if (!project) return { customer_id: null, contacts: [] };
  const customer = await getCustomerByName(project.customer);
  if (!customer) return { customer_id: null, contacts: [] };
  const withContacts = (await listCustomersWithContacts()).find((c) => c.id === customer.id);
  return { customer_id: customer.id, contacts: withContacts?.contacts ?? [] };
}

/**
 * Record the customer's PO for a job, say that one is on its way, or say the
 * customer doesn't issue them and name who to bill instead.
 *
 * The point of it being here rather than on an invoice is timing: the PO
 * normally lands well before anything is billed, and the number written on the
 * first invoice is the number somebody had to go and find. Recorded on the job
 * the day it arrives, it is on file before the billing starts and every invoice
 * raised afterwards is filled in from it.
 *
 * The same answer the sale dialog takes, validated the same way (see
 * `parsePurchaseOrderForm`): a received PO needs its number, a job with no PO
 * needs somebody to bill. A contact picked from the list is copied from its
 * record rather than from the name the form sent with it.
 */
export async function setPurchaseOrderAction(
  projectId: number,
  input: PurchaseOrderForm
): Promise<{ ok: boolean; error?: string }> {
  await requireBiller();

  const parsed = parsePurchaseOrderForm(input);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  let details = parsed.details;
  if (details.po_status === 'none' && details.billing_contact_id != null) {
    const contact = await getContact(details.billing_contact_id);
    if (!contact) return { ok: false, error: 'That contact no longer exists — pick another.' };
    details = withBillingContact(details, contact);
  }

  const project = await getProject(projectId);
  if (!project) return { ok: false, error: 'That job no longer exists.' };

  await setProjectPurchaseOrder(projectId, details);
  revalidateBilling(projectId);
  return { ok: true };
}

/* ------------------------------------------------------ The invoice PDF */

/** Same ceiling as project files — a scanned invoice has no business being
 *  bigger, and the limit is what keeps the inline blobs sane. */
const MAX_PDF_BYTES = 10_000_000; // 10 MB

/**
 * Attach the PDF that was sent to the customer to one invoice, replacing
 * whatever was there. One invoice has one invoice document, so re-uploading is
 * how a wrong file gets corrected rather than something to clean up first.
 *
 * The invoice is checked against the project the caller named, so an id from
 * somebody else's job can't be written to even by a biller.
 */
export async function uploadInvoicePdfAction(
  projectId: number,
  invoiceId: number,
  formData: FormData
): Promise<{ error?: string; filename?: string }> {
  const user = await requireBiller();
  if (!(await invoiceBelongsToProject(invoiceId, projectId))) {
    return { error: 'That invoice is not on this job.' };
  }

  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose a file to attach.' };
  if (file.size > MAX_PDF_BYTES) return { error: 'The invoice file must be under 10 MB.' };

  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniffUpload(buf, file.name || '');
  if (!kind) {
    void recordAudit({
      kind: 'upload_refused',
      actorId: user.id,
      detail: { filename: file.name || 'invoice', claimed: file.type || null },
    });
    return { error: UPLOAD_REFUSED };
  }
  const mime = kind.mime;
  await setInvoiceFile({
    invoice_id: invoiceId,
    filename: file.name || 'invoice.pdf',
    mime,
    size: file.size,
    data: `data:${mime};base64,${buf.toString('base64')}`,
    uploaded_by: user.id,
    uploader_name: user.name,
  });

  revalidateBilling(projectId);
  return { filename: file.name || 'invoice.pdf' };
}

/** Detach an invoice's PDF. The invoice row itself is left alone. */
export async function removeInvoicePdfAction(
  projectId: number,
  invoiceId: number
): Promise<{ error?: string }> {
  await requireBiller();
  if (!(await invoiceBelongsToProject(invoiceId, projectId))) {
    return { error: 'That invoice is not on this job.' };
  }
  await deleteInvoiceFile(invoiceId);
  revalidateBilling(projectId);
  return {};
}

/* ------------------------------------------- Contract value & change orders */

/** Everything the change-order dialog needs, as of the moment it opens. */
export interface ContractValueContext {
  current: number;
  /** Derived from the earliest change; equals `current` on an unchanged job. */
  soldAt: number;
  summary: BillingSummary;
  changes: ProjectValueChange[];
}

/**
 * Loaded when the dialog opens rather than passed down from the job header.
 *
 * The header is on every tab and has no business paying for a job's invoice
 * rows, and the figures the dialog reasons about — what has been invoiced, what
 * is left to bill — have to be the ones true now, not the ones true when the
 * page was rendered. Same shape as the billing desk opening a job's ledger.
 */
export async function getContractValueContextAction(
  projectId: number
): Promise<ContractValueContext | null> {
  await requireBiller();
  const [project, invoices, changes] = await Promise.all([
    getProject(projectId),
    listProjectInvoices(projectId),
    listProjectValueChanges(projectId),
  ]);
  if (!project) return null;
  return {
    current: project.value,
    soldAt: originalContractValue(project.value, changes),
    summary: billingSummary(project, tallyInvoices(invoices)),
    changes,
  };
}

/**
 * Record a change to a sold job's contract value.
 *
 * Admins and managers only — the same line the Billing tab and the invoice
 * ledger draw, and a tightening: this used to be a bare text input on the Edit
 * Project form that any non-employee could retype, with nothing recording that
 * they had.
 *
 * Every check that matters is here rather than in the dialog. The dialog hides
 * the form on a locked job and disables Save on an empty reason, but that is
 * courtesy — a stale tab, or a direct call, has to meet the same rules.
 */
export async function changeContractValueAction(
  projectId: number,
  input: { value: string; co_number: string; reason: string }
): Promise<{ ok: boolean; error?: string }> {
  const user = await requireBiller();

  // Arrives as typed ("$27,500.00"), the same way invoice amounts do.
  const parsed = parseFloat(String(input.value ?? '').replace(/[$,\s]/g, ''));
  if (!Number.isFinite(parsed)) return { ok: false, error: 'Enter the new contract value.' };
  if (parsed < 0) {
    return {
      ok: false,
      error: "A contract value can't be negative — use 0 for work that is no longer billable.",
    };
  }
  // Money is dollars and cents and the column is a float: round once, here, so
  // the stored value, the history row and every variance agree on the figure.
  const value = Math.round(parsed * 100) / 100;

  const reason = String(input.reason ?? '').trim();
  if (!reason) return { ok: false, error: 'Say why the contract value is changing.' };

  const res = await recordProjectValueChange({
    project_id: projectId,
    new_value: value,
    co_number: String(input.co_number ?? '').trim() || null,
    reason,
    changed_by: user.id,
  });
  if (res.status === 'missing') return { ok: false, error: 'That job no longer exists.' };
  if (res.status === 'locked') return { ok: false, error: CONTRACT_LOCK_REASON[res.stage] };
  if (res.status === 'noop') {
    return { ok: false, error: `This job is already worth ${money(res.value)} — nothing changed.` };
  }

  revalidateBilling(projectId);
  return { ok: true };
}
