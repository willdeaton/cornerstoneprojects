import {
  getUserName,
  listProjectInvoices,
  listProjectTime,
  listProjectValueChanges,
  projectHours,
} from '@/lib/data';
import {
  getPublishedVersion,
  listHolidays,
  listScheduleChanges,
  listScheduleTasks,
  listSubcontractors,
} from '@/lib/schedule-data';
import { billingSummary, originalContractValue, tallyInvoices } from '@/lib/billing';
import { shortDate } from '@/lib/format';
import { OnHoldBadge } from '@/components/ui';
import { JobBilling } from '@/components/billing/JobBilling';
import { loadProject, requireJobUser, canBill } from './job';
import { StatusProgress } from './StatusProgress';
import { ScheduleSection } from './ScheduleSection';
import { ProjectTime } from './ProjectTime';
import { OnHoldControl } from '@/app/(app)/schedule/OnHoldControl';

export const dynamic = 'force-dynamic';

/**
 * The job, top to bottom: where it stands, its schedule, its billing and the
 * time on it. One page, because running a job means reading those together —
 * what was four tabs is four cards in the order the work happens.
 *
 * Billing is behind the same gate as the desk — admins and managers — and the
 * data for it is only fetched for them.
 */
export default async function ProjectOverview({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireJobUser();
  const { id: idParam } = await params;
  const project = await loadProject(idParam);
  const id = project.id;
  const biller = canBill(user);

  const [
    hours,
    entries,
    tasks,
    holidays,
    subs,
    publication,
    changes,
    invoices,
    valueChanges,
    closedByName,
  ] = await Promise.all([
    projectHours(id),
    listProjectTime(id),
    listScheduleTasks({ projectId: id }),
    listHolidays(),
    listSubcontractors({ activeOnly: true }),
    getPublishedVersion(id),
    listScheduleChanges(id),
    biller ? listProjectInvoices(id) : Promise.resolve([]),
    biller ? listProjectValueChanges(id) : Promise.resolve([]),
    biller && project.billing_closed_by
      ? getUserName(project.billing_closed_by)
      : Promise.resolve(null),
  ]);

  return (
    <div className="space-y-6">
      <div className="card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="brand-heading text-sm text-brand-gray">Status &amp; Progress</h2>
            {/* A hold is not a fourth status — it sits alongside them. */}
            {project.on_hold && (
              <OnHoldBadge reason={project.on_hold_reason} since={project.on_hold_since} />
            )}
          </div>
          <OnHoldControl
            projectId={id}
            projectName={project.name}
            onHold={project.on_hold}
            reason={project.on_hold_reason}
            since={project.on_hold_since}
            compact={false}
          />
        </div>
        <StatusProgress id={id} status={project.status} progress={project.progress} />
        {project.on_hold && project.on_hold_reason && (
          <p className="mt-3 text-sm text-amber-800">
            On hold — waiting on {project.on_hold_reason}
            {project.on_hold_since ? ` · since ${shortDate(project.on_hold_since)}` : ''}
          </p>
        )}
      </div>

      <ScheduleSection
        project={{
          id: project.id,
          name: project.name,
          customer: project.customer,
          due_date: project.due_date,
          hard_finish_date: project.hard_finish_date,
          on_hold: project.on_hold,
          on_hold_reason: project.on_hold_reason,
          on_hold_since: project.on_hold_since,
        }}
        tasks={tasks}
        subs={subs.map((s) => ({ id: s.id, name: s.name, trade: s.trade }))}
        holidays={holidays.map((h) => h.day)}
        published={
          publication
            ? {
                version: publication.version,
                published_at: publication.published_at,
                published_by_name: publication.published_by_name ?? null,
                changeCount: changes.length,
              }
            : null
        }
        changes={changes}
        canUnpublish={user.role === 'admin'}
        boardHref={`/schedule?job=${id}`}
        showHold={false}
      />

      {biller && (
        <JobBilling
          project={project}
          summary={billingSummary(project, tallyInvoices(invoices))}
          invoices={invoices}
          valueChanges={valueChanges}
          holdReason={project.billing_hold_reason}
          closedAt={project.billing_closed_at}
          closedByName={closedByName}
          soldAt={originalContractValue(project.value, valueChanges)}
          deskHref={`/billing?job=${id}`}
        />
      )}

      <ProjectTime entries={entries} totalHours={hours} />
    </div>
  );
}
