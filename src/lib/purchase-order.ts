import type { PurchaseOrderDetails, PurchaseOrderStatus } from './types';

/*
 * The PO question as a form answers it, and the parsing that turns the
 * answer into what the database stores. Pure — no React, no database — so the
 * dialog that asks at the sale, the card that edits it on the job, and the
 * actions behind both validate the same way.
 */

/** Every field of the PO form, as typed. Blank strings for the untouched ones. */
export interface PurchaseOrderForm {
  po_status: PurchaseOrderStatus;
  po_number: string;
  /** As typed ("$27,500.00"), like an invoice amount. Blank for an open PO. */
  po_amount: string;
  /** YYYY-MM-DD from a date input, or blank. */
  po_date: string;
  /** A contact chosen from the customer's list, or null for one typed in. */
  billing_contact_id: number | null;
  billing_contact_name: string;
  billing_contact_email: string;
  billing_contact_phone: string;
}

export function blankPurchaseOrderForm(status: PurchaseOrderStatus = 'received'): PurchaseOrderForm {
  return {
    po_status: status,
    po_number: '',
    po_amount: '',
    po_date: '',
    billing_contact_id: null,
    billing_contact_name: '',
    billing_contact_email: '',
    billing_contact_phone: '',
  };
}

/** The form pre-filled from what a job already has on file. */
export function purchaseOrderFormFrom(po: {
  po_status: PurchaseOrderStatus | null;
  po_number: string | null;
  po_amount: number | null;
  po_date: string | null;
  billing_contact_id: number | null;
  billing_contact_name: string | null;
  billing_contact_email: string | null;
  billing_contact_phone: string | null;
}): PurchaseOrderForm {
  const status: PurchaseOrderStatus = po.po_number?.trim()
    ? 'received'
    : (po.po_status ?? 'received');
  return {
    po_status: status,
    po_number: po.po_number ?? '',
    po_amount:
      po.po_amount == null
        ? ''
        : Number.isInteger(po.po_amount)
          ? String(po.po_amount)
          : po.po_amount.toFixed(2),
    po_date: po.po_date ?? '',
    billing_contact_id: po.billing_contact_id,
    billing_contact_name: po.billing_contact_name ?? '',
    billing_contact_email: po.billing_contact_email ?? '',
    billing_contact_phone: po.billing_contact_phone ?? '',
  };
}

/** A date input's value, kept only if it really is one (YYYY-MM-DD). */
function isoDate(raw: string | null | undefined): string | null {
  const v = String(raw ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

function clean(v: string | null | undefined): string | null {
  const t = String(v ?? '').trim();
  return t === '' ? null : t;
}

export type ParsedPurchaseOrder =
  | { ok: true; details: PurchaseOrderDetails }
  | { ok: false; error: string };

/**
 * Turn the form into what gets written, or say what is missing.
 *
 * The rules are the ones the UI shows, enforced again here so a stale tab or a
 * direct call meets them too:
 *   received — a PO number is required; the amount, if given, is money ≥ 0.
 *   awaiting — nothing else is needed; the job is flagged until the PO lands.
 *   none     — somebody has to be billed: a contact from the list, or a name.
 *
 * A contact picked from the list arrives as an id; the caller copies its
 * details from the record (see `withBillingContact`) rather than trusting the
 * name the form sent alongside it.
 */
export function parsePurchaseOrderForm(input: PurchaseOrderForm): ParsedPurchaseOrder {
  const status = input.po_status;
  if (status !== 'received' && status !== 'awaiting' && status !== 'none') {
    return { ok: false, error: 'Say whether a PO was received, is on its way, or isn’t needed.' };
  }

  if (status === 'received') {
    const number = clean(input.po_number);
    if (!number) return { ok: false, error: 'Enter the PO number.' };
    const rawAmount = String(input.po_amount ?? '').replace(/[$,\s]/g, '');
    let amount: number | null = null;
    if (rawAmount) {
      const parsed = parseFloat(rawAmount);
      if (!Number.isFinite(parsed)) {
        return {
          ok: false,
          error: "Enter what the PO authorizes, or leave it blank if it doesn't say.",
        };
      }
      if (parsed < 0) return { ok: false, error: "A PO can't authorize a negative amount." };
      // Rounded once, here, so the figure stored and every variance against it
      // agree — the same rule the contract value goes in under.
      amount = Math.round(parsed * 100) / 100;
    }
    return {
      ok: true,
      details: {
        po_status: 'received',
        po_number: number,
        po_amount: amount,
        po_date: isoDate(input.po_date),
        billing_contact_id: null,
        billing_contact_name: null,
        billing_contact_email: null,
        billing_contact_phone: null,
      },
    };
  }

  if (status === 'awaiting') {
    return {
      ok: true,
      details: {
        po_status: 'awaiting',
        po_number: null,
        po_amount: null,
        po_date: null,
        billing_contact_id: null,
        billing_contact_name: null,
        billing_contact_email: null,
        billing_contact_phone: null,
      },
    };
  }

  // No PO: the invoice has to go to somebody.
  const contactId =
    input.billing_contact_id != null && Number.isFinite(Number(input.billing_contact_id))
      ? Number(input.billing_contact_id)
      : null;
  const name = clean(input.billing_contact_name);
  if (contactId == null && !name) {
    return { ok: false, error: 'Choose who the invoice goes to when there is no PO.' };
  }
  return {
    ok: true,
    details: {
      po_status: 'none',
      po_number: null,
      po_amount: null,
      po_date: null,
      billing_contact_id: contactId,
      billing_contact_name: name,
      billing_contact_email: clean(input.billing_contact_email),
      billing_contact_phone: clean(input.billing_contact_phone),
    },
  };
}

/** The same details with the contact's record copied over whatever was typed. */
export function withBillingContact(
  details: PurchaseOrderDetails,
  contact: { id: number; name: string; email: string | null; phone: string | null }
): PurchaseOrderDetails {
  return {
    ...details,
    billing_contact_id: contact.id,
    billing_contact_name: contact.name,
    billing_contact_email: contact.email,
    billing_contact_phone: contact.phone,
  };
}

/** Who to bill, as one line: "Jane Doe (jane@x.com, 555-0100)". */
export function billingContactLabel(po: {
  billing_contact_name: string | null;
  billing_contact_email: string | null;
  billing_contact_phone: string | null;
}): string | null {
  const name = clean(po.billing_contact_name);
  if (!name) return null;
  const detail = [clean(po.billing_contact_email), clean(po.billing_contact_phone)].filter(Boolean);
  return detail.length ? `${name} (${detail.join(', ')})` : name;
}
