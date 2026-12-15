'use server';

import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import {
  getProject,
  getProjectHubCounts,
  getProjectSyncPair,
  listInvoiceTallies,
  listNotes,
  projectHours,
  type ProjectHubCounts,
} from '@/lib/data';
import { listCrewNotes, listHolidays, listScheduleTasks } from '@/lib/schedule-data';
import { computeSchedule, crewBudget, crewRoster, projectedEnd } from '@/lib/schedule-math';
import { billingSummary, EMPTY_TALLY, type BillingSummary } from '@/lib/billing';
import { hasQuoteSyncDrift, quoteSyncDiff } from '@/lib/quote-sync';
import { jobLifecycle, type Lifecycle } from '@/lib/job-lifecycle';
import { isOriginKey, type OriginKey } from '@/lib/origins';
import type { CrewNote, Note, Project, TaskStatus } from '@/lib/types';

/**
 * One job, read whole, for the side panel that opens off the billing desk and
 * the schedule — everything the job's tabs would show, in a shape that is
 * plain data and fits on one scroll.
 *
 * Read-only on purpose: every edit stays on the page that owns it. What this
 * saves is the round trip to the job page and back just to *look*.
 */
export interface JobSnapshot {
  project: Project;
  hours: number;
  counts: ProjectHubCounts;
  phases: {
    id: number;
    name: string;
    status: TaskStatus;
    start: string | null;
    end: string | null;
    /** "2 of ours a day · 6/8 crew days booked", or the sub carrying it. */
    crew: string;
    /** Crew days still to book on this phase. */
    short: number;
    roster: string[];
  }[];
  projectedFinish: string | null;
  crewDaysShort: number;
  /** Null for a viewer who can't see billing. */
  billing: {
    summary: BillingSummary;
    po: { number: string | null; amount: number | null; date: string | null };
    holdReason: string | null;
    closedAt: string | null;
  } | null;
  /** The quote has been revised since the sale and the job hasn't been told. */
  quoteRevised: boolean;
  notes: Note[];
  crewNotes: CrewNote[];
  lifecycle: Lifecycle;
}

/** How many of the newest notes of each kind the panel carries. */
const NOTE_LIMIT = 3;

export async function getJobSnapshotAction(
  projectId: number,
  from?: string
): Promise<JobSnapshot | { error: string }> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  // The same line `requireJobUser` draws: an employee never sees a job page,
  // so they never see this either.
  if (user.role === 'employee') return { error: 'Not authorized.' };
  const canBill = user.role === 'admin' || user.role === 'manager';
  const origin: OriginKey | null = isOriginKey(from) ? from : null;

  const project = await getProject(projectId);
  if (!project) return { error: 'That job no longer exists.' };

  const [hours, counts, tasks, holidays, tallies, notes, crewNotes, pair] = await Promise.all([
    projectHours(projectId),
    getProjectHubCounts(projectId),
    listScheduleTasks({ projectId }),
    listHolidays(),
    canBill ? listInvoiceTallies([projectId]) : Promise.resolve(new Map()),
    listNotes(projectId),
    listCrewNotes(projectId),
    getProjectSyncPair(projectId),
  ]);

  // Real dates off the dependency chain, with the same solver every view uses.
  const calendar = { holidays: new Set(holidays.map((h) => h.day)) };
  const { windows } = computeSchedule(tasks, calendar);
  let crewDaysShort = 0;
  const phases = [...tasks]
    .map((t) => {
      const w = windows.get(t.id);
      const budget = crewBudget(t, w, calendar);
      // A finished job's shortfall is nothing anybody can act on.
      if (project.status !== 'completed') crewDaysShort += budget.remaining;
      const ours =
        budget.capacity > 0
          ? `${t.subcontractor_name ? 'plus ' : ''}${budget.needed} of ours a day · ${budget.filled}/${budget.capacity} crew days booked`
          : null;
      const crew = [t.subcontractor_name ? `Subcontracted to ${t.subcontractor_name}` : null, ours]
        .filter(Boolean)
        .join(', ');
      return {
        id: t.id,
        name: t.name,
        status: t.status,
        start: w?.start ?? t.start_date ?? null,
        end: w?.end ?? null,
        crew: crew || 'Nobody planned',
        short: project.status === 'completed' ? 0 : budget.remaining,
        roster: crewRoster(t).map((r) => `${r.name} (${r.days}d)`),
      };
    })
    .sort((a, b) => ((a.start ?? '') < (b.start ?? '') ? -1 : (a.start ?? '') > (b.start ?? '') ? 1 : 0));

  const summary = canBill ? billingSummary(project, tallies.get(projectId) ?? EMPTY_TALLY) : null;

  const lifecycle = jobLifecycle({
    projectId,
    quoteId: project.quote_id,
    quoteNumber: project.quote_number,
    status: project.status,
    completedAt: project.completed_at,
    onHold: project.on_hold,
    onHoldReason: project.on_hold_reason,
    phaseCount: tasks.length,
    crewDaysShort,
    billing: summary,
    billingHoldReason: project.billing_hold_reason,
    from: origin,
  });

  return {
    project,
    hours,
    counts,
    phases,
    projectedFinish: projectedEnd(
      tasks.map((t) => t.id),
      windows
    ),
    crewDaysShort,
    billing: summary
      ? {
          summary,
          po: { number: project.po_number, amount: project.po_amount, date: project.po_date },
          holdReason: project.billing_hold_reason,
          closedAt: project.billing_closed_at,
        }
      : null,
    quoteRevised: !!pair && hasQuoteSyncDrift(quoteSyncDiff(pair.quote, pair.project)),
    notes: notes.slice(0, NOTE_LIMIT),
    crewNotes: crewNotes.slice(0, NOTE_LIMIT),
    lifecycle,
  };
}
