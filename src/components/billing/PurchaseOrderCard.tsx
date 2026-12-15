'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { CustomerContact, Project } from '@/lib/types';
import { money, shortDate } from '@/lib/format';
import {
  poRemaining,
  poOverrun,
  purchaseOrderStatus,
  type BillingStage,
  type JobPurchaseOrder,
} from '@/lib/billing';
import {
  blankPurchaseOrderForm,
  billingContactLabel,
  purchaseOrderFormFrom,
  type PurchaseOrderForm,
} from '@/lib/purchase-order';
import { PurchaseOrderFields } from '@/components/quotes/PurchaseOrderFields';
import { billingContactOptionsAction, setPurchaseOrderAction } from '@/app/actions/billing';

/**
 * The customer's PO for the job — recorded before anything is billed, which is
 * the whole reason it lives here rather than on an invoice.
 *
 * A PO normally arrives with the award, weeks before the first invoice; the
 * number typed onto that invoice is a number somebody had to go and find, and
 * a job whose PO never got written down anywhere is a job that gets billed and
 * then bounced. So the question is asked the moment the quote is marked sold
 * (see `MarkSoldDialog`), the answer sits on this card from then on, and a PO
 * on file fills in every invoice raised afterwards.
 *
 * The answer has three shapes, and the card shows which: a PO on file, a PO
 * the customer is still sending (flagged on the desk until it lands), or a
 * customer who doesn't issue them, in which case the card names who the
 * invoice goes to instead. A job sold before the question existed reads as it
 * always did — no PO on file — until somebody answers it here.
 *
 * A job billed across more than one PO still overrides it per invoice: the
 * invoice's own PO column is the truth for that invoice, and this is the
 * default it starts from.
 */

/** What the card needs off the project row. */
export type PurchaseOrderProject = Pick<Project, 'id' | 'customer'> & JobPurchaseOrder;

export function PurchaseOrderCard({
  project,
  invoiced,
  stage,
  variant = 'card',
  onChanged,
}: {
  project: PurchaseOrderProject;
  /** Everything raised against the job, for what is left on the PO. */
  invoiced: number;
  /** Where the job's billing stands, so the nudge is phrased for it. */
  stage: BillingStage;
  /** `inline` drops the card chrome, for a panel already inside a card. */
  variant?: 'card' | 'inline';
  /** Called after a save lands, for a caller holding its own copy of the job. */
  onChanged?: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<PurchaseOrderForm>(() => purchaseOrderFormFrom(project));
  // The customer's contacts, loaded the first time the form opens. Null until
  // then; the id is null when the job's customer was never saved to the list.
  const [contacts, setContacts] = useState<CustomerContact[] | null>(null);
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [contactsLoaded, setContactsLoaded] = useState(false);

  // The saved PO, as of the last render from the server. Kept in step while the
  // form is closed — the billing desk rewrites its rows under this card — and
  // left alone while somebody is typing into it.
  const {
    po_number,
    po_amount,
    po_date,
    po_status,
    billing_contact_id,
    billing_contact_name,
    billing_contact_email,
    billing_contact_phone,
  } = project;
  useEffect(() => {
    if (editing) return;
    setForm(
      purchaseOrderFormFrom({
        po_number,
        po_amount,
        po_date,
        po_status,
        billing_contact_id,
        billing_contact_name,
        billing_contact_email,
        billing_contact_phone,
      })
    );
  }, [
    editing,
    po_number,
    po_amount,
    po_date,
    po_status,
    billing_contact_id,
    billing_contact_name,
    billing_contact_email,
    billing_contact_phone,
  ]);

  useEffect(() => {
    if (!editing || contactsLoaded) return;
    let cancelled = false;
    billingContactOptionsAction(project.id)
      .then((res) => {
        if (cancelled) return;
        setCustomerId(res.customer_id);
        setContacts(res.contacts);
        setContactsLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setCustomerId(null);
        setContacts([]);
        setContactsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [editing, contactsLoaded, project.id]);

  const status = purchaseOrderStatus(project);
  const left = poRemaining(project, invoiced);
  const over = poOverrun(project, invoiced);
  const billTo = billingContactLabel(project);

  function openEditor() {
    // A job nobody has answered for opens on the question itself; a job with
    // an answer opens on that answer.
    setForm(status ? purchaseOrderFormFrom(project) : blankPurchaseOrderForm());
    setError(null);
    setEditing(true);
  }

  function save() {
    setError(null);
    start(async () => {
      const res = await setPurchaseOrderAction(project.id, form);
      if (!res.ok) {
        setError(res.error ?? 'Could not save that.');
        return;
      }
      setEditing(false);
      onChanged?.();
      router.refresh();
    });
  }

  return (
    <div className={variant === 'inline' ? '' : 'card p-5'}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="brand-heading text-sm text-brand-gray">Purchase Order</h2>
        {!editing && (
          <button
            type="button"
            className="text-xs font-medium text-brand-gray hover:text-brand-ink hover:underline"
            onClick={openEditor}
          >
            {status === 'received' ? 'Edit PO' : status === 'awaiting' ? 'Record PO' : status === 'none' ? 'Edit' : '+ Add PO'}
          </button>
        )}
      </div>

      {editing ? (
        <div className="space-y-3">
          <PurchaseOrderFields
            value={form}
            onChange={(next) => {
              setForm(next);
              setError(null);
            }}
            contacts={contactsLoaded ? contacts : null}
            customerId={customerId}
            customerName={project.customer}
            disabled={pending}
            onContactAdded={(c) => setContacts((prev) => [...(prev ?? []), c])}
          />

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              className="btn-secondary px-3 py-1 text-xs"
              onClick={() => {
                setEditing(false);
                setError(null);
              }}
              disabled={pending}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary px-3 py-1 text-xs"
              onClick={save}
              disabled={pending}
            >
              {pending ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      ) : status === 'received' ? (
        <div className="space-y-2">
          <p className="text-lg font-semibold text-brand-ink">{project.po_number}</p>
          <p className="tnum text-xs text-brand-gray">
            {project.po_amount != null
              ? `Authorizes ${money(project.po_amount, { cents: true })}`
              : 'Open against the contract — no amount on the PO'}
            {project.po_date ? ` · received ${shortDate(project.po_date)}` : ''}
          </p>

          {over != null ? (
            <p className="text-sm text-amber-700">
              Invoiced {money(over, { cents: true })} over what this PO authorizes — the customer
              needs a revised PO before the balance goes out.
            </p>
          ) : (
            left != null && (
              <p className="tnum text-sm text-brand-gray">
                <strong className="text-brand-ink">{money(left, { cents: true })}</strong> left on
                this PO
              </p>
            )
          )}

          <p className="text-xs text-brand-gray">New invoices start out billed against it.</p>
          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          )}
        </div>
      ) : status === 'awaiting' ? (
        <div className="space-y-2">
          <p className="text-sm font-medium text-amber-700">Awaiting the customer&apos;s PO.</p>
          <p className="text-xs text-brand-gray">
            {stage === 'ready_to_bill'
              ? 'This job is waiting to be billed — record the PO number as soon as it arrives, before the invoice goes out.'
              : 'The customer said one is coming. Record the number here when it lands, and every invoice raised on this job is filled in from it.'}
          </p>
        </div>
      ) : status === 'none' ? (
        <div className="space-y-2">
          <p className="text-sm font-medium text-brand-ink">No PO — this customer doesn&apos;t issue them.</p>
          {billTo ? (
            <p className="text-sm text-brand-gray">
              Bill to <strong className="text-brand-ink">{project.billing_contact_name}</strong>
              {project.billing_contact_email ? (
                <>
                  {' · '}
                  <a className="hover:underline" href={`mailto:${project.billing_contact_email}`}>
                    {project.billing_contact_email}
                  </a>
                </>
              ) : null}
              {project.billing_contact_phone ? ` · ${project.billing_contact_phone}` : ''}
            </p>
          ) : (
            <p className="text-sm text-amber-700">Nobody is named to bill to — add a contact.</p>
          )}
          <p className="text-xs text-brand-gray">Not flagged as waiting on paperwork.</p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm font-medium text-amber-700">No customer PO on file.</p>
          <p className="text-xs text-brand-gray">
            {stage === 'ready_to_bill'
              ? 'This job is waiting to be billed — record the PO before the invoice goes out, or say that one is on its way or isn’t needed.'
              : 'Record it as soon as it arrives, or say that one is on its way or that this customer doesn’t issue them.'}
          </p>
          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          )}
        </div>
      )}
    </div>
  );
}
