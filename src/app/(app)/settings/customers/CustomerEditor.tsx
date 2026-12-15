'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Modal } from '@/components/Modal';
import { BackToList } from '@/components/ListMemory';
import type { CustomerActivity } from '@/lib/data';
import type { CustomerContact, CustomerStatus, CustomerWithContacts } from '@/lib/types';
import {
  CUSTOMER_REGIONS,
  CUSTOMER_STATUSES,
  CUSTOMER_STATUS_LABELS,
  CUSTOMER_TAX_CODES,
  CUSTOMER_TERMS,
  RESIDENTIAL_ABBREVIATION,
  RESIDENTIAL_REGION,
  customerFullAddress,
} from '@/lib/customers';
import { shortDate } from '@/lib/format';
import { ABBREVIATION_LENGTH, normalizeAbbreviation } from '@/lib/quote-number';
import {
  saveCustomerAction,
  deleteCustomerAction,
  saveContactAction,
  deleteContactAction,
} from '@/app/actions/catalog';

/** Today as MMDDYY, so the abbreviation hint shows a real-looking quote number. */
function sampleDateSuffix(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}${pad(d.getDate())}${String(d.getFullYear()).slice(2)}`;
}

/** The card's fields as the form holds them — strings, so blanks are ''. */
type Form = {
  name: string;
  residential: boolean;
  abbreviation: string;
  region: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  status: CustomerStatus;
  notes: string;
  billing_address: string;
  site_address: string;
  terms: string;
  tax_code: string;
  out_of_town: boolean;
};

function formFrom(c: CustomerWithContacts | null): Form {
  return {
    name: c?.name ?? '',
    residential: c?.residential ?? false,
    abbreviation: c?.abbreviation ?? '',
    region: c?.region ?? '',
    address: c?.address ?? '',
    city: c?.city ?? '',
    state: c?.state ?? '',
    zip: c?.zip ?? '',
    status: c?.status ?? 'active',
    notes: c?.notes ?? '',
    billing_address: c?.billing_address ?? '',
    site_address: c?.site_address ?? '',
    terms: c?.terms ?? '',
    tax_code: c?.tax_code ?? '',
    out_of_town: c?.out_of_town ?? false,
  };
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/**
 * One customer, edited in place: the company card, the billing card and the
 * people there. Saving writes the whole card at once; contacts save on their
 * own as they are added, since each is its own row.
 *
 * `customer` null is the New Customer page — the same card, blank, which opens
 * the saved customer's own page once it has an id to add contacts against.
 */
export function CustomerEditor({
  customer,
  activity,
}: {
  customer: CustomerWithContacts | null;
  activity: CustomerActivity | null;
}) {
  const router = useRouter();
  const [initial, setInitial] = useState<Form>(() => formFrom(customer));
  const [form, setForm] = useState<Form>(initial);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [contactModal, setContactModal] = useState<{ contact?: CustomerContact } | null>(null);
  const [pending, start] = useTransition();

  // A fresh server read (after a contact save, say) resets the baseline, but
  // never what is being typed.
  useEffect(() => {
    const next = formFrom(customer);
    setInitial(next);
    setForm((f) => (JSON.stringify(f) === JSON.stringify(initial) ? next : f));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer]);

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(initial), [form, initial]);

  // Typed changes shouldn't vanish on an accidental reload or back-swipe.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function set<K extends keyof Form>(key: K) {
    return (value: Form[K]) => {
      setSavedFlash(false);
      setForm((f) => ({ ...f, [key]: value }));
    };
  }

  const fullAddress = customerFullAddress({
    address: form.address,
    city: form.city,
    state: form.state,
    zip: form.zip,
  });
  // What the server will store, shown where the form forces a value.
  const shownAbbreviation = form.residential ? RESIDENTIAL_ABBREVIATION : form.abbreviation;
  const shownRegion = form.residential ? RESIDENTIAL_REGION : form.region;

  async function save() {
    setError(null);
    setSaving(true);
    const res = await saveCustomerAction({ id: customer?.id, ...form });
    if (!res.ok) {
      setError(res.error ?? 'Could not save.');
      setSaving(false);
      return;
    }
    if (!customer) {
      // A new customer has an id now — carry on on its own page.
      router.push(`/settings/customers/${res.id}`);
      return;
    }
    setInitial(form);
    setSaving(false);
    setSavedFlash(true);
    router.refresh();
  }

  function remove() {
    if (!customer) return;
    const n = customer.contacts.length;
    if (
      !confirm(
        `Delete "${customer.name}"${n ? ` and its ${plural(n, 'contact')}` : ''}? Quotes and jobs that name this customer keep their copy. This can't be undone.`
      )
    )
      return;
    start(async () => {
      await deleteCustomerAction(customer.id);
      router.push('/settings/customers');
    });
  }

  function removeContact(ct: CustomerContact) {
    if (!confirm(`Delete contact "${ct.name}"?`)) return;
    start(async () => {
      await deleteContactAction(ct.id);
      router.refresh();
    });
  }

  const summary = customer
    ? [
        plural(customer.contacts.length, 'contact'),
        plural(activity?.quote_count ?? 0, 'estimate'),
        activity?.last_job
          ? `last job done ${shortDate(activity.last_job.on_date)}${
              activity.last_job.quote_number ? ` (${activity.last_job.quote_number})` : ''
            }`
          : 'no completed job',
        activity?.last_quote
          ? `last estimate ${shortDate(activity.last_quote.on_date)}${
              activity.last_quote.quote_number ? ` (${activity.last_quote.quote_number})` : ''
            }`
          : 'no estimate yet',
      ].join(' · ')
    : 'Save the card, then add the people there.';

  return (
    <div>
      <div className="mb-4">
        <BackToList
          listKey="customers"
          fallback="/settings/customers"
          className="text-sm font-medium text-brand-gray hover:text-brand-ink"
        >
          ← Customers
        </BackToList>
      </div>

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="brand-heading truncate text-2xl text-brand-ink sm:text-3xl">
            {customer ? customer.name : 'New customer'}
          </h1>
          <p className="mt-1 text-sm text-brand-gray">{summary}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {savedFlash && !dirty && (
            <span className="text-sm font-medium text-brand-green-dark">Saved ✓</span>
          )}
          {customer && (
            <button type="button" className="btn-danger" onClick={remove} disabled={pending || saving}>
              Delete
            </button>
          )}
          <button
            type="button"
            className="btn-primary"
            onClick={save}
            disabled={saving || (customer ? !dirty : !form.name.trim())}
          >
            {saving ? 'Saving…' : customer ? 'Save changes' : 'Create customer'}
          </button>
        </div>
      </div>

      {error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="space-y-6">
        {/* ------------------------------------------------------ Company */}
        <section className="card">
          <h2 className="brand-heading border-b border-surface-line px-5 py-3 text-sm text-brand-ink">
            Company
          </h2>
          <div className="space-y-4 p-5">
            <div>
              <label className="label" htmlFor="cust-name">
                Customer name *
              </label>
              <input
                id="cust-name"
                className="input"
                value={form.name}
                onChange={(e) => set('name')(e.target.value)}
                placeholder="ARH-Highlands"
                autoFocus={!customer}
              />
            </div>

            <div>
              <label className="flex items-center gap-2 text-sm font-medium text-brand-ink">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-surface-line-strong accent-brand-green"
                  checked={form.residential}
                  onChange={(e) => set('residential')(e.target.checked)}
                />
                Check if residential customer
              </label>
              <p className="mt-1 text-xs text-brand-gray">
                Residential customers are always {RESIDENTIAL_ABBREVIATION}, are always in the{' '}
                {RESIDENTIAL_REGION} region, and a homeowner&apos;s quotes all number from the one
                code.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="cust-abbr">
                  Abbreviation
                </label>
                <input
                  id="cust-abbr"
                  className="input font-mono uppercase tracking-widest disabled:bg-surface-sunken disabled:text-brand-gray"
                  value={shownAbbreviation}
                  onChange={(e) => set('abbreviation')(normalizeAbbreviation(e.target.value))}
                  maxLength={ABBREVIATION_LENGTH}
                  placeholder="ARH"
                  disabled={form.residential}
                />
                <p className="mt-1 text-xs text-brand-gray">
                  Starts every quote number for this customer —{' '}
                  {shownAbbreviation.length === ABBREVIATION_LENGTH ? shownAbbreviation : 'ABC'}
                  {sampleDateSuffix()}. Three letters, unique to this customer.
                </p>
              </div>
              <div>
                <label className="label" htmlFor="cust-region">
                  Region
                </label>
                <select
                  id="cust-region"
                  className="input disabled:bg-surface-sunken disabled:text-brand-gray"
                  value={shownRegion}
                  onChange={(e) => set('region')(e.target.value)}
                  disabled={form.residential}
                >
                  <option value="">Unassigned</option>
                  {CUSTOMER_REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="label" htmlFor="cust-address">
                Address
              </label>
              <input
                id="cust-address"
                className="input"
                value={form.address}
                onChange={(e) => set('address')(e.target.value)}
                placeholder="105 Stephen Dr"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="cust-city">
                  City
                </label>
                <input
                  id="cust-city"
                  className="input"
                  value={form.city}
                  onChange={(e) => set('city')(e.target.value)}
                  placeholder="Georgetown"
                />
              </div>
              <div>
                <label className="label" htmlFor="cust-state">
                  State
                </label>
                <input
                  id="cust-state"
                  className="input uppercase"
                  value={form.state}
                  onChange={(e) => set('state')(e.target.value.toUpperCase().slice(0, 2))}
                  placeholder="KY"
                  maxLength={2}
                />
              </div>
              <div>
                <label className="label" htmlFor="cust-zip">
                  Zip
                </label>
                <input
                  id="cust-zip"
                  className="input"
                  value={form.zip}
                  onChange={(e) => set('zip')(e.target.value)}
                  placeholder="40324"
                  inputMode="numeric"
                />
              </div>
              <div>
                <label className="label" htmlFor="cust-status">
                  Status
                </label>
                <select
                  id="cust-status"
                  className="input"
                  value={form.status}
                  onChange={(e) => set('status')(e.target.value as CustomerStatus)}
                >
                  {CUSTOMER_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {CUSTOMER_STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-brand-gray">
                  Inactive customers stay listed and searchable.
                </p>
              </div>
            </div>

            <div>
              <label className="label" htmlFor="cust-notes">
                Notes
              </label>
              <textarea
                id="cust-notes"
                className="input min-h-[72px] resize-y"
                value={form.notes}
                onChange={(e) => set('notes')(e.target.value)}
                placeholder="Internal notes — gate codes, who to ask for, how they like to be billed"
              />
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------ Billing */}
        <section className="card">
          <h2 className="brand-heading border-b border-surface-line px-5 py-3 text-sm text-brand-ink">
            Billing
          </h2>
          <div className="space-y-4 p-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="cust-billing">
                  Billing address
                </label>
                <textarea
                  id="cust-billing"
                  className="input min-h-[72px] resize-y"
                  value={form.billing_address}
                  onChange={(e) => set('billing_address')(e.target.value)}
                  placeholder={'Accounts Payable\nPO Box 100\nLexington, KY 40502'}
                />
                <p className="mt-1 text-xs text-brand-gray">
                  {fullAddress ? `Blank — quotes use ${fullAddress}.` : 'Blank — quotes use the address above.'}
                </p>
              </div>
              <div>
                <label className="label" htmlFor="cust-site">
                  Site / shipping address
                </label>
                <textarea
                  id="cust-site"
                  className="input min-h-[72px] resize-y"
                  value={form.site_address}
                  onChange={(e) => set('site_address')(e.target.value)}
                  placeholder={'Receiving dock\n200 Industrial Way\nGeorgetown, KY 40324'}
                />
                <p className="mt-1 text-xs text-brand-gray">
                  {fullAddress
                    ? `Blank — the schedule sends crews to ${fullAddress}.`
                    : 'Blank — the schedule sends crews to the address above.'}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="cust-terms">
                  Terms
                </label>
                <select
                  id="cust-terms"
                  className="input"
                  value={form.terms}
                  onChange={(e) => set('terms')(e.target.value)}
                >
                  <option value="">— None —</option>
                  {CUSTOMER_TERMS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="cust-tax">
                  Tax code
                </label>
                <select
                  id="cust-tax"
                  className="input"
                  value={form.tax_code}
                  onChange={(e) => set('tax_code')(e.target.value)}
                >
                  <option value="">— None —</option>
                  {CUSTOMER_TAX_CODES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="sm:w-1/2 sm:pr-2">
              <label className="label" htmlFor="cust-oot">
                Out of town work
              </label>
              <select
                id="cust-oot"
                className="input"
                value={form.out_of_town ? 'yes' : 'no'}
                onChange={(e) => set('out_of_town')(e.target.value === 'yes')}
              >
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </select>
              <p className="mt-1 text-xs text-brand-gray">
                Work for this customer means travel. Flagged on the customer list so it is priced
                that way.
              </p>
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------- Contacts */}
        <section className="card">
          <div className="flex items-center justify-between border-b border-surface-line px-5 py-3">
            <h2 className="brand-heading text-sm text-brand-ink">Contacts</h2>
            {customer && (
              <button type="button" className="btn-secondary px-3 py-1.5" onClick={() => setContactModal({})}>
                + Add contact
              </button>
            )}
          </div>
          {!customer ? (
            <p className="p-5 text-sm text-brand-gray">Create the customer first, then add the people there.</p>
          ) : customer.contacts.length === 0 ? (
            <p className="p-5 text-sm text-brand-gray">
              No contacts yet. The main contact is who the customer list shows.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-surface-line text-left">
                    <th className="eyebrow px-5 py-2.5">Name</th>
                    <th className="eyebrow px-3 py-2.5">Email</th>
                    <th className="eyebrow px-3 py-2.5">Phone</th>
                    <th className="eyebrow px-3 py-2.5">Mobile</th>
                    <th className="eyebrow px-3 py-2.5">Main</th>
                    <th className="px-3 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {customer.contacts.map((ct) => (
                    <tr key={ct.id} className="border-b border-surface-line last:border-0">
                      <td className="px-5 py-3">
                        <span className="block font-semibold text-brand-ink">{ct.name}</span>
                        {ct.title && <span className="block text-xs text-brand-gray">{ct.title}</span>}
                      </td>
                      <td className="px-3 py-3">
                        {ct.email ? (
                          <a
                            href={`mailto:${ct.email}`}
                            className="font-medium text-brand-green-dark hover:underline"
                          >
                            {ct.email}
                          </a>
                        ) : (
                          <span className="text-brand-gray">—</span>
                        )}
                      </td>
                      <td className="tnum whitespace-nowrap px-3 py-3 text-brand-ink">{ct.phone ?? '—'}</td>
                      <td className="tnum whitespace-nowrap px-3 py-3 text-brand-ink">{ct.mobile ?? '—'}</td>
                      <td className="px-3 py-3">
                        {ct.is_main && <span className="badge bg-blue-500/10 text-blue-700">Main</span>}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            className="btn-secondary px-2.5 py-1 text-xs"
                            onClick={() => setContactModal({ contact: ct })}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-danger px-2.5 py-1 text-xs"
                            onClick={() => removeContact(ct)}
                            disabled={pending}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {customer && contactModal && (
        <ContactFormModal
          customerId={customer.id}
          customerName={customer.name}
          contact={contactModal.contact}
          // The first person on file is the one to reach.
          defaultMain={customer.contacts.length === 0}
          onClose={() => setContactModal(null)}
          onSaved={() => {
            setContactModal(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

/* -------------------------------------------------------------- Contact form */

function ContactFormModal({
  customerId,
  customerName,
  contact,
  defaultMain,
  onClose,
  onSaved,
}: {
  customerId: number;
  customerName: string;
  contact?: CustomerContact;
  defaultMain: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(contact?.name ?? '');
  const [title, setTitle] = useState(contact?.title ?? '');
  const [email, setEmail] = useState(contact?.email ?? '');
  const [phone, setPhone] = useState(contact?.phone ?? '');
  const [mobile, setMobile] = useState(contact?.mobile ?? '');
  const [isMain, setIsMain] = useState(contact ? contact.is_main : defaultMain);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    setError(null);
    setSaving(true);
    const res = await saveContactAction({
      id: contact?.id,
      customer_id: customerId,
      name,
      title,
      email,
      phone,
      mobile,
      is_main: isMain,
    });
    if (res.ok) onSaved();
    else {
      setError(res.error ?? 'Could not save.');
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`${contact ? 'Edit' : 'Add'} contact — ${customerName}`}>
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Name *</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Doe" autoFocus />
          </div>
          <div>
            <label className="label">Title</label>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Facilities Director" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Email</label>
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="jane@example.com" />
          </div>
          <div>
            <label className="label">Phone</label>
            <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(555) 555-0123" />
          </div>
          <div>
            <label className="label">Mobile</label>
            <input className="input" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="(555) 555-0456" />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium text-brand-ink">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-surface-line-strong accent-brand-green"
            checked={isMain}
            onChange={(e) => setIsMain(e.target.checked)}
          />
          Main contact
          <span className="font-normal text-brand-gray">— who the customer list shows</span>
        </label>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
