import type { BillingSummary } from './billing';
import type { ProjectStatus } from './types';
import { jobHref, type JobTab } from './origins';

/**
 * Where a job is in its life — quoted, sold, scheduled, worked, completed,
 * invoiced, paid, closed — and the one thing to do next.
 *
 * Nothing here is stored. Each step is read off facts the app already keeps:
 * the quote link, the phase count, the project's status and completion stamp,
 * and the derived billing stage. So the strip can never disagree with the tabs
 * it points at, and a job that is reopened or un-paid steps back on its own.
 *
 * Pure module — no server imports — because the same strip is drawn by the
 * server-rendered job layout and by the client-side job panel.
 */

export type LifecycleKey =
  | 'quoted'
  | 'sold'
  | 'scheduled'
  | 'in_progress'
  | 'completed'
  | 'invoiced'
  | 'paid'
  | 'closed';

export interface LifecycleStep {
  key: LifecycleKey;
  label: string;
  /** done — behind us; current — the next thing to happen; upcoming — after that.
   *  skipped — a step this job never had (a project added without a quote). */
  state: 'done' | 'current' | 'upcoming' | 'skipped';
  /** Where this step is done, carrying `from` when the caller has one. */
  href: string;
}

export interface LifecycleNext {
  label: string;
  href: string;
}

export interface Lifecycle {
  steps: LifecycleStep[];
  /** The obvious next move for the viewer, or null when there isn't one. */
  next: LifecycleNext | null;
  /** A standing condition worth saying beside the strip: a hold. */
  note: string | null;
}

export interface LifecycleInput {
  projectId: number;
  quoteId: number | null;
  quoteNumber: string | null;
  status: ProjectStatus;
  completedAt: string | null;
  /** Parked waiting on somebody else (the schedule's hold), with its reason. */
  onHold?: boolean;
  onHoldReason?: string | null;
  phaseCount: number;
  /** Crew days still to book across the job's phases, when the caller knows. */
  crewDaysShort?: number | null;
  /** Null for a viewer who can't see billing: those steps are left off. */
  billing: Pick<BillingSummary, 'stage' | 'count' | 'paidCount' | 'billedCount'> | null;
  /** The billing hold reason, when there is one. */
  billingHoldReason?: string | null;
  /** Carried onto every href so the way back survives. */
  from?: 'projects' | 'billing' | 'schedule' | 'quotes' | null;
}

export function jobLifecycle(i: LifecycleInput): Lifecycle {
  const tab = (t: JobTab) => jobHref(i.projectId, { from: i.from ?? null, tab: t });
  const stage = i.billing?.stage ?? null;
  const billed = !!i.billing && i.billing.billedCount > 0;
  const allPaid = !!i.billing && i.billing.count > 0 && i.billing.paidCount === i.billing.count;

  const done: Record<LifecycleKey, boolean> = {
    quoted: i.quoteId != null || !!i.quoteNumber,
    sold: true,
    scheduled: i.phaseCount > 0,
    in_progress: i.status === 'in_progress' || i.status === 'completed',
    completed: i.status === 'completed',
    // Billing reads off the derived stage, with the row counts to say what a
    // closed job actually got to: a close-out with money owed is still closed,
    // but it never got to paid.
    invoiced: billed || stage === 'invoiced' || stage === 'paid',
    paid: stage === 'paid' || (stage === 'closed' && allPaid),
    closed: stage === 'closed',
  };

  const all: { key: LifecycleKey; label: string; href: string; billing?: true }[] = [
    {
      key: 'quoted',
      label: 'Quoted',
      href:
        i.quoteId != null
          ? `/quotes/${i.quoteId}/edit?back=${encodeURIComponent(`/projects/${i.projectId}`)}`
          : tab(''),
    },
    { key: 'sold', label: 'Sold', href: tab('') },
    { key: 'scheduled', label: 'Scheduled', href: tab('schedule') },
    { key: 'in_progress', label: 'In Progress', href: tab('') },
    { key: 'completed', label: 'Completed', href: tab('') },
    { key: 'invoiced', label: 'Invoiced', href: tab('billing'), billing: true },
    { key: 'paid', label: 'Paid', href: tab('billing'), billing: true },
    { key: 'closed', label: 'Closed', href: `/billing?job=${i.projectId}`, billing: true },
  ];
  const visible = all.filter((s) => !s.billing || i.billing);

  // Steps a job went past without ever having: a quote it was never given, or
  // a schedule it never needed because the work was started (or finished)
  // without phases on the board. Neither is something still to do.
  const skipped: Partial<Record<LifecycleKey, boolean>> = {
    quoted: !done.quoted,
    scheduled: !done.scheduled && done.in_progress,
  };

  // The current step is the first one neither done nor skipped. Progress
  // billing can put "invoiced" ahead of "completed"; the strip still points at
  // the earliest open step, which is the work.
  let currentKey: LifecycleKey | null = null;
  for (const s of visible) {
    if (!done[s.key] && !skipped[s.key]) {
      currentKey = s.key;
      break;
    }
  }

  const steps: LifecycleStep[] = visible.map((s) => ({
    key: s.key,
    label: s.label,
    href: s.href,
    state: done[s.key]
      ? 'done'
      : skipped[s.key]
        ? 'skipped'
        : s.key === currentKey
          ? 'current'
          : 'upcoming',
  }));

  return { steps, next: nextMove(i, currentKey, stage), note: holdNote(i, stage) };
}

function nextMove(
  i: LifecycleInput,
  current: LifecycleKey | null,
  stage: BillingSummary['stage'] | null
): LifecycleNext | null {
  const tab = (t: JobTab) => jobHref(i.projectId, { from: i.from ?? null, tab: t });
  switch (current) {
    case 'scheduled':
      return { label: 'Plan the schedule', href: tab('schedule') };
    case 'in_progress':
      if (i.crewDaysShort && i.crewDaysShort > 0) {
        return {
          label: `Staff it — ${i.crewDaysShort} crew ${i.crewDaysShort === 1 ? 'day' : 'days'} to book`,
          href: `/schedule?job=${i.projectId}`,
        };
      }
      return { label: 'Mark it in progress', href: tab('') };
    case 'completed':
      return { label: 'Mark it completed', href: tab('') };
    case 'invoiced':
      if (stage === 'on_hold') return { label: 'Billing is on hold — review it', href: tab('billing') };
      return { label: 'Bill it on the desk', href: `/billing?job=${i.projectId}` };
    case 'paid':
      if (stage === 'on_hold') return { label: 'Billing is on hold — review it', href: tab('billing') };
      return { label: 'Record the payment', href: tab('billing') };
    case 'closed':
      return { label: 'Close it out on the desk', href: `/billing?job=${i.projectId}` };
    default:
      return null;
  }
}

function holdNote(i: LifecycleInput, stage: BillingSummary['stage'] | null): string | null {
  if (i.onHold) return `On hold${i.onHoldReason ? ` — ${i.onHoldReason}` : ''}`;
  if (stage === 'on_hold') {
    return `Billing on hold${i.billingHoldReason ? ` — ${i.billingHoldReason}` : ''}`;
  }
  return null;
}
