'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { quoteUndecided, type QuoteStatus } from '@/lib/types';
import type { PurchaseOrderForm } from '@/lib/purchase-order';
import { DropdownMenu } from '@/components/DropdownMenu';
import { WonCelebration } from '@/components/WonCelebration';
import { jobHref } from '@/lib/origins';
import { MarkSoldDialog } from '@/components/quotes/MarkSoldDialog';
import {
  convertQuoteAction,
  markQuoteAwaitingResponseAction,
  markQuoteLostAction,
  reopenQuoteAction,
  deleteQuoteAction,
} from '@/app/actions/quotes';

export function QuoteActions({
  id,
  status,
  projectId = null,
}: {
  id: number;
  status: QuoteStatus;
  /** The job a sold quote became, when it still exists. */
  projectId?: number | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  // The PO answer, held from the dialog until the celebration has run.
  const [soldPo, setSoldPo] = useState<PurchaseOrderForm | null>(null);
  const router = useRouter();

  /**
   * Actions that can refuse report it back. The menu only offers what the
   * quote's current status allows, but a list open in two tabs can be a status
   * behind — so a refusal is shown rather than swallowed, and the refresh that
   * follows brings the row's real options back.
   */
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    if (res && typeof res === 'object' && 'error' in res) {
      setError(String((res as { error: string }).error));
    }
    router.refresh();
  }

  /**
   * Selling asks the PO question first — before the job exists, so the answer
   * is written with it — then gets the celebration, and gets it *before* the
   * conversion. The conversion redirects to the new project, which would
   * unmount this component and cut the overlay off mid-air, so the action
   * waits until the celebration is done (or the user has clicked through it).
   */
  function markSold() {
    setAsking(true);
  }

  function soldConfirmed(po: PurchaseOrderForm) {
    setAsking(false);
    setSoldPo(po);
    setCelebrating(true);
  }

  function afterCelebration() {
    setCelebrating(false);
    const po = soldPo;
    setSoldPo(null);
    if (po) void run(() => convertQuoteAction(id, po));
  }

  const undecided = quoteUndecided(status);

  return (
    <>
      <MarkSoldDialog
        quoteId={id}
        open={asking}
        onCancel={() => setAsking(false)}
        onConfirm={soldConfirmed}
      />
      <WonCelebration
        open={celebrating}
        headline="Sold!"
        subline="Setting the project up…"
        onDone={afterCelebration}
      />
      {error && (
        <p className="mb-1 text-xs font-medium text-red-700" role="alert">
          {error}
        </p>
      )}
      <DropdownMenu width={176} disabled={busy}>
        {(close) => (
          <>
            <Link
              href={`/quotes/${id}/print`}
              className="menu-item font-medium"
              onClick={close}
            >
              View / PDF
            </Link>
            <Link
              href={`/quotes/${id}/edit`}
              className="menu-item"
              onClick={close}
            >
              Edit Quote
            </Link>
            {projectId != null && (
              <Link
                href={jobHref(projectId, { from: 'quotes' })}
                className="menu-item-accent"
                onClick={close}
              >
                Open Project →
              </Link>
            )}
            <Link
              href={`/quotes/${id}/edit?history=1`}
              className="menu-item"
              onClick={close}
            >
              Version History
            </Link>
            {status === 'open' && (
              <button
                className="menu-item"
                onClick={() => {
                  close();
                  run(() => markQuoteAwaitingResponseAction(id));
                }}
              >
                Mark Awaiting Response
              </button>
            )}
            {undecided && (
              <button
                className="menu-item-accent"
                onClick={() => {
                  close();
                  markSold();
                }}
              >
                Mark Sold → Project
              </button>
            )}
            {undecided && (
              <button
                className="menu-item"
                onClick={() => {
                  close();
                  run(() => markQuoteLostAction(id));
                }}
              >
                Mark Lost
              </button>
            )}
            {status === 'awaiting_response' && (
              <button
                className="menu-item"
                onClick={() => {
                  close();
                  run(() => reopenQuoteAction(id));
                }}
              >
                Back to Open
              </button>
            )}
            {!undecided && (
              <button
                className="menu-item"
                onClick={() => {
                  close();
                  run(() => reopenQuoteAction(id));
                }}
              >
                Reopen
              </button>
            )}
            <button
              className="menu-item-danger"
              onClick={() => {
                close();
                if (confirm('Delete this quote? This cannot be undone.')) run(() => deleteQuoteAction(id));
              }}
            >
              Delete
            </button>
          </>
        )}
      </DropdownMenu>
    </>
  );
}
