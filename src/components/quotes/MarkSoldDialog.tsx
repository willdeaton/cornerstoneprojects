'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/Modal';
import { money } from '@/lib/format';
import type { CustomerContact } from '@/lib/types';
import {
  blankPurchaseOrderForm,
  parsePurchaseOrderForm,
  type PurchaseOrderForm,
} from '@/lib/purchase-order';
import { soldDialogContextAction, type SoldDialogContext } from '@/app/actions/quotes';
import { PurchaseOrderFields } from './PurchaseOrderFields';

/**
 * The question asked the moment a quote is marked sold: what about the PO?
 *
 * A PO normally arrives with the award, and a job sold without anybody
 * writing down whether one came — or is coming, or never will — is the job
 * the billing desk finds weeks later with nothing on file and nobody to ask.
 * So it is asked here, before the job exists, and the answer is written with
 * the job in the same transaction.
 *
 * The dialog loads what it needs when it opens (the quote's headline and the
 * customer's contacts), takes the answer, checks it the same way the server
 * will, and hands it back. It never converts the quote itself: the caller
 * runs the celebration and the conversion, so the single and the bulk path
 * can share one dialog and differ only in what they do with the answer.
 */
export function MarkSoldDialog({
  quoteId,
  open,
  step,
  confirmLabel = 'Mark Sold',
  onCancel,
  onConfirm,
}: {
  quoteId: number;
  open: boolean;
  /** For a bulk sale: which quote of how many this is. */
  step?: { index: number; total: number };
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: (po: PurchaseOrderForm) => void;
}) {
  const [context, setContext] = useState<SoldDialogContext | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<PurchaseOrderForm>(() => blankPurchaseOrderForm());
  const [contacts, setContacts] = useState<CustomerContact[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Fresh each time it opens — for a different quote, or the same one again.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setContext(null);
    setLoadError(null);
    setError(null);
    setForm(blankPurchaseOrderForm());
    setContacts(null);
    soldDialogContextAction(quoteId)
      .then((ctx) => {
        if (cancelled) return;
        if (!ctx) {
          setLoadError('That quote no longer exists.');
          return;
        }
        setContext(ctx);
        setContacts(ctx.customer?.contacts ?? []);
      })
      .catch(() => {
        if (!cancelled) setLoadError('Could not load the quote. Please try again.');
      });
    return () => {
      cancelled = true;
    };
  }, [open, quoteId]);

  function confirm() {
    const parsed = parsePurchaseOrderForm(form);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setError(null);
    onConfirm(form);
  }

  const quote = context?.quote;
  const title = step
    ? `Mark sold — quote ${step.index} of ${step.total}`
    : quote?.quote_number
      ? `Mark ${quote.quote_number} sold`
      : 'Mark quote sold';

  return (
    <Modal open={open} onClose={onCancel} title={title} wide>
      <div className="space-y-5">
        {loadError ? (
          <p className="rounded-md bg-red-50 p-3 text-sm text-red-700" role="alert">
            {loadError}
          </p>
        ) : !quote ? (
          <p className="text-sm text-brand-gray">Loading…</p>
        ) : (
          <>
            <div className="rounded-lg border border-black/10 bg-black/[0.02] px-4 py-3">
              <p className="text-sm font-semibold text-brand-ink">
                {quote.customer}
                {quote.project_name ? ` — ${quote.project_name}` : ''}
              </p>
              <p className="tnum mt-0.5 text-xs text-brand-gray">
                {quote.quote_number ? `${quote.quote_number} · ` : ''}
                {money(quote.bid_value)} · becomes a new project
              </p>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium text-brand-ink">
                Did a purchase order come with the award?
              </p>
              <PurchaseOrderFields
                value={form}
                onChange={(next) => {
                  setForm(next);
                  setError(null);
                }}
                contacts={contacts}
                customerId={context?.customer?.id ?? null}
                customerName={quote.customer}
                onContactAdded={(c) => setContacts((prev) => [...(prev ?? []), c])}
              />
            </div>
          </>
        )}

        {error && (
          <p className="rounded-md bg-red-50 p-3 text-sm text-red-700" role="alert">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={confirm} disabled={!quote}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
