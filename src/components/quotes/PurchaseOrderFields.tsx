'use client';

import { useState } from 'react';
import type { CustomerContact, PurchaseOrderStatus } from '@/lib/types';
import type { PurchaseOrderForm } from '@/lib/purchase-order';
import { quickAddContactAction } from '@/app/actions/catalog';

/**
 * The PO question, as a form: did the customer's PO come with the award, is
 * it on its way, or does this customer not issue them?
 *
 * Shared by the dialog that asks it the moment a quote is marked sold and by
 * the PO card that edits the answer on the job afterwards, so the two can
 * never ask it differently. The third answer needs a name: with no PO, the
 * invoice still has to go to somebody, so a billing contact is picked from the
 * customer's list — or added to it right here — or typed in when the customer
 * was never saved to the list at all.
 */

const OPTIONS: { value: PurchaseOrderStatus; label: string; hint: string }[] = [
  {
    value: 'received',
    label: 'PO received',
    hint: 'The customer sent a purchase order — record the number.',
  },
  {
    value: 'awaiting',
    label: 'Awaiting PO',
    hint: 'One is on its way. The job is flagged on the billing desk until it lands.',
  },
  {
    value: 'none',
    label: 'No PO',
    hint: 'This customer doesn’t issue POs — choose who the invoice goes to.',
  },
];

/** Sentinel option values in the contact picker. */
const TYPED = '__typed__';
const ADD_NEW = '__add__';

export function PurchaseOrderFields({
  value,
  onChange,
  contacts,
  customerId,
  customerName,
  disabled = false,
  onContactAdded,
}: {
  value: PurchaseOrderForm;
  onChange: (next: PurchaseOrderForm) => void;
  /** The customer's contacts to bill to. Null while they are still loading. */
  contacts: CustomerContact[] | null;
  /** The saved customer's id, for adding a contact; null when the customer isn't on the books. */
  customerId: number | null;
  customerName: string;
  disabled?: boolean;
  /** A contact added inline, so the caller can keep its own list current. */
  onContactAdded?: (contact: CustomerContact) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [addForm, setAddForm] = useState({ name: '', title: '', email: '', phone: '' });
  const [addSaving, setAddSaving] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const patch = (p: Partial<PurchaseOrderForm>) => onChange({ ...value, ...p });

  // What the picker shows: the chosen contact's id, or "typed" once the
  // contact is being entered by hand.
  const pickerValue =
    value.billing_contact_id != null
      ? String(value.billing_contact_id)
      : value.billing_contact_name || value.billing_contact_email || value.billing_contact_phone
        ? TYPED
        : '';

  function pickContact(raw: string) {
    if (raw === ADD_NEW) {
      setAdding(true);
      setAddError(null);
      return;
    }
    if (raw === TYPED) {
      patch({ billing_contact_id: null });
      return;
    }
    if (raw === '') {
      patch({
        billing_contact_id: null,
        billing_contact_name: '',
        billing_contact_email: '',
        billing_contact_phone: '',
      });
      return;
    }
    const contact = (contacts ?? []).find((c) => String(c.id) === raw);
    if (!contact) return;
    patch({
      billing_contact_id: contact.id,
      billing_contact_name: contact.name,
      billing_contact_email: contact.email ?? '',
      billing_contact_phone: contact.phone ?? '',
    });
  }

  async function saveNewContact() {
    if (customerId == null) return;
    const name = addForm.name.trim();
    if (!name) {
      setAddError('Contact name is required.');
      return;
    }
    setAddSaving(true);
    setAddError(null);
    try {
      const res = await quickAddContactAction({
        customer_id: customerId,
        name,
        title: addForm.title.trim() || null,
        email: addForm.email.trim() || null,
        phone: addForm.phone.trim() || null,
      });
      if (!res.ok || !res.contact) {
        setAddError(res.error ?? 'Could not add the contact.');
        return;
      }
      onContactAdded?.(res.contact);
      patch({
        billing_contact_id: res.contact.id,
        billing_contact_name: res.contact.name,
        billing_contact_email: res.contact.email ?? '',
        billing_contact_phone: res.contact.phone ?? '',
      });
      setAdding(false);
      setAddForm({ name: '', title: '', email: '', phone: '' });
    } catch {
      setAddError('Could not add the contact. Please try again.');
    } finally {
      setAddSaving(false);
    }
  }

  const typedContact = (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div>
        <label className="label">Bill to (name) *</label>
        <input
          className="input"
          value={value.billing_contact_name}
          onChange={(e) => patch({ billing_contact_id: null, billing_contact_name: e.target.value })}
          placeholder="Jane Doe"
          disabled={disabled}
        />
      </div>
      <div>
        <label className="label">Email</label>
        <input
          className="input"
          type="email"
          value={value.billing_contact_email}
          onChange={(e) => patch({ billing_contact_id: null, billing_contact_email: e.target.value })}
          placeholder="ap@example.com"
          disabled={disabled}
        />
      </div>
      <div>
        <label className="label">Phone</label>
        <input
          className="input"
          value={value.billing_contact_phone}
          onChange={(e) => patch({ billing_contact_id: null, billing_contact_phone: e.target.value })}
          placeholder="(555) 555-0123"
          disabled={disabled}
        />
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Purchase order" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {OPTIONS.map((opt) => {
          const on = value.po_status === opt.value;
          return (
            <label
              key={opt.value}
              className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors duration-150 ${
                on
                  ? 'border-brand-green bg-brand-green/[0.08]'
                  : 'border-surface-line hover:bg-black/[0.02]'
              } ${disabled ? 'cursor-default opacity-60' : ''}`}
            >
              <input
                type="radio"
                name="po_status"
                className="mt-0.5"
                value={opt.value}
                checked={on}
                disabled={disabled}
                onChange={() => patch({ po_status: opt.value })}
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-brand-ink">{opt.label}</span>
                <span className="mt-0.5 block text-xs text-brand-gray">{opt.hint}</span>
              </span>
            </label>
          );
        })}
      </div>

      {value.po_status === 'received' && (
        <div className="space-y-3">
          <div>
            <label className="label">PO # *</label>
            <input
              className="input"
              value={value.po_number}
              onChange={(e) => patch({ po_number: e.target.value })}
              placeholder="e.g. PO-88214"
              disabled={disabled}
              autoFocus
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Amount authorized</label>
              <input
                className="input"
                value={value.po_amount}
                onChange={(e) => patch({ po_amount: e.target.value })}
                placeholder="Optional"
                inputMode="decimal"
                disabled={disabled}
              />
            </div>
            <div>
              <label className="label">Date received</label>
              <input
                type="date"
                className="input"
                value={value.po_date}
                onChange={(e) => patch({ po_date: e.target.value })}
                disabled={disabled}
              />
            </div>
          </div>
          <p className="text-xs text-brand-gray">
            Leave the amount blank for a PO written against the contract with no figure of its own.
            Every invoice raised on the job starts out billed against this PO.
          </p>
        </div>
      )}

      {value.po_status === 'awaiting' && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          The job will show <strong>Awaiting PO</strong> on its billing card and the billing desk
          until the number is recorded — add it from the job&apos;s Purchase Order card when it
          arrives.
        </p>
      )}

      {value.po_status === 'none' && (
        <div className="space-y-3">
          {customerId == null ? (
            <>
              <p className="text-xs text-brand-gray">
                <span className="font-semibold text-brand-ink">{customerName}</span> isn&apos;t in
                the customer list, so type who the invoice should go to.
              </p>
              {typedContact}
            </>
          ) : (
            <>
              <div>
                <label className="label">Bill to *</label>
                {contacts == null ? (
                  <p className="text-sm text-brand-gray">Loading contacts…</p>
                ) : (
                  <select
                    className="input"
                    value={adding ? ADD_NEW : pickerValue}
                    onChange={(e) => pickContact(e.target.value)}
                    disabled={disabled}
                  >
                    <option value="">Choose a contact…</option>
                    {contacts.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.name}
                        {c.title ? ` — ${c.title}` : ''}
                        {c.email ? ` (${c.email})` : ''}
                      </option>
                    ))}
                    <option value={ADD_NEW}>+ Add a new contact for {customerName}…</option>
                    <option value={TYPED}>Type a contact instead…</option>
                  </select>
                )}
              </div>

              {adding && (
                <div className="space-y-3 rounded-lg border border-black/10 bg-black/[0.02] p-3">
                  <p className="text-xs font-semibold text-brand-ink">
                    New contact for {customerName}
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="label">Name *</label>
                      <input
                        className="input"
                        value={addForm.name}
                        onChange={(e) => setAddForm((f) => ({ ...f, name: e.target.value }))}
                        disabled={addSaving}
                        autoFocus
                      />
                    </div>
                    <div>
                      <label className="label">Title</label>
                      <input
                        className="input"
                        value={addForm.title}
                        onChange={(e) => setAddForm((f) => ({ ...f, title: e.target.value }))}
                        placeholder="Accounts payable"
                        disabled={addSaving}
                      />
                    </div>
                    <div>
                      <label className="label">Email</label>
                      <input
                        className="input"
                        type="email"
                        value={addForm.email}
                        onChange={(e) => setAddForm((f) => ({ ...f, email: e.target.value }))}
                        disabled={addSaving}
                      />
                    </div>
                    <div>
                      <label className="label">Phone</label>
                      <input
                        className="input"
                        value={addForm.phone}
                        onChange={(e) => setAddForm((f) => ({ ...f, phone: e.target.value }))}
                        disabled={addSaving}
                      />
                    </div>
                  </div>
                  {addError && (
                    <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{addError}</p>
                  )}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      className="btn-secondary px-3 py-1 text-xs"
                      onClick={() => {
                        setAdding(false);
                        setAddError(null);
                      }}
                      disabled={addSaving}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn-primary px-3 py-1 text-xs"
                      onClick={() => void saveNewContact()}
                      disabled={addSaving}
                    >
                      {addSaving ? 'Adding…' : 'Add contact'}
                    </button>
                  </div>
                </div>
              )}

              {!adding && pickerValue === TYPED && typedContact}

              {!adding && value.billing_contact_id != null && (
                <p className="text-xs text-brand-gray">
                  Invoices go to{' '}
                  <span className="font-semibold text-brand-ink">{value.billing_contact_name}</span>
                  {value.billing_contact_email ? ` · ${value.billing_contact_email}` : ''}
                  {value.billing_contact_phone ? ` · ${value.billing_contact_phone}` : ''}.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
