import Link from 'next/link';
import { money, shortDate } from '@/lib/format';
import { OnHoldBadge, ProjectStatusBadge } from '@/components/ui';
import { Suspense } from 'react';
import { OriginBackLink } from '@/components/ListMemory';
import { loadProject, loadQuoteRevision, requireJobUser, canBill } from './job';
import { getJobLifecycleFacts } from '@/lib/data';
import { billingSummary } from '@/lib/billing';
import { jobLifecycle } from '@/lib/job-lifecycle';
import { JobLifecycle } from '@/components/job/JobLifecycle';
import { QuoteRevisionBanner } from '@/components/billing/QuoteRevisionBanner';
import { tabsForRole } from './project-tabs';
import { ProjectTabs } from './ProjectTabs';
import { ProjectHeaderActions } from './ProjectHeaderActions';

export const dynamic = 'force-dynamic';

/**
 * The frame every tab of a job shares: who the job is for, what it's worth,
 * the two dates that don't move, and the tabs themselves.
 *
 * Deliberately only project-row data, with one exception: the lifecycle strip
 * under the figures reads the phase count and the invoice tally, which is one
 * indexed query (`getJobLifecycleFacts`) — cheap enough to carry on every tab,
 * and the point of the strip is that it is on every tab. Anything heavier —
 * hours logged, the projected finish off the phase chain, the ledger itself —
 * belongs to the tab that owns it, so opening Files doesn't pay for the
 * schedule solver.
 */
export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const user = await requireJobUser();
  const { id } = await params;
  const project = await loadProject(id);
  // Null unless this job's quote has been edited since it was sold.
  const [revision, facts] = await Promise.all([
    loadQuoteRevision(project.id),
    getJobLifecycleFacts(project.id),
  ]);
  const biller = canBill(user);
  const lifecycle = jobLifecycle({
    projectId: project.id,
    quoteId: project.quote_id,
    quoteNumber: project.quote_number,
    status: project.status,
    completedAt: project.completed_at,
    onHold: project.on_hold,
    onHoldReason: project.on_hold_reason,
    phaseCount: facts.phaseCount,
    billing: biller ? billingSummary(project, facts.tally) : null,
    billingHoldReason: project.billing_hold_reason,
  });

  return (
    <div>
      <div className="mb-5">
        {/* Returns to wherever the job was opened from — the desk, the
            schedule, a quote — not always the Projects list. Reads the URL,
            so it's a client component behind a boundary the layout can keep
            static. */}
        <Suspense
          fallback={
            <Link
              href="/projects"
              className="text-sm font-medium text-brand-gray hover:text-brand-ink"
            >
              ← Back to Projects
            </Link>
          }
        >
          <OriginBackLink
            defaultKey="projects"
            className="text-sm font-medium text-brand-gray hover:text-brand-ink"
          />
        </Suspense>
      </div>

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-gray">
              {project.customer}
            </p>
            <ProjectStatusBadge status={project.status} />
            {/* Beside the status, never instead of it: a held job is still not
                started or still in progress, and losing that would hide where
                the work had actually got to. */}
            {project.on_hold && (
              <OnHoldBadge reason={project.on_hold_reason} since={project.on_hold_since} />
            )}
          </div>
          <h1 className="brand-heading mt-1 text-2xl text-brand-ink sm:text-3xl">{project.name}</h1>
          <p className="mt-1 text-sm text-brand-gray">
            {project.category ?? 'Uncategorized'}
            {project.location ? ` · ${project.location}` : ''}
            {project.quote_number ? (
              <>
                {' · Quote '}
                {project.quote_id ? (
                  <Link
                    // `back=` brings the quote's own "← Back" to this job
                    // rather than the Quotes list it would otherwise assume.
                    href={`/quotes/${project.quote_id}/edit?back=/projects/${project.id}`}
                    className="font-medium text-brand-green-dark underline underline-offset-2 hover:text-brand-ink"
                  >
                    {project.quote_number}
                  </Link>
                ) : (
                  project.quote_number
                )}
              </>
            ) : (
              ''
            )}
          </p>
          {project.site_address && (
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                project.site_address
              )}`}
              target="_blank"
              rel="noreferrer"
              className="mt-1 block text-sm font-medium text-brand-green-dark hover:underline"
              title="Directions to the job site"
            >
              {project.site_address}
            </a>
          )}
        </div>
        <ProjectHeaderActions project={project} canChangeValue={canBill(user)} />
      </div>

      {/* Above the figures it would move, and on every tab rather than only
          Billing: a job quoting a price nobody has agreed to any more is worth
          knowing about while you are scheduling it, not just while you are
          invoicing it. */}
      {revision && (
        <div className="mb-6">
          <QuoteRevisionBanner state={revision} />
        </div>
      )}

      {/* Carried across every tab: what the job is worth, and the two dates it
          is answerable to. The planned and projected dates live on Overview,
          next to the phases they come from. */}
      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <HeaderStat label="Contract Value" value={money(project.value)} />
        <HeaderStat label="Progress" value={`${project.progress}%`} />
        <HeaderStat label="Due" value={shortDate(project.due_date)} />
        <HeaderStat
          label="Must Finish By"
          value={shortDate(project.hard_finish_date)}
          hint={project.hard_finish_date ? 'Committed' : undefined}
        />
      </div>

      {/* Where the job is in its life, and the next move. On every tab, like
          the figures above it — the strip is how you get from this tab to the
          one the next step happens on. */}
      <div className="mb-6">
        <Suspense fallback={null}>
          <JobLifecycle lifecycle={lifecycle} />
        </Suspense>
      </div>

      <ProjectTabs projectId={project.id} tabs={tabsForRole(user.role)} />

      {children}
    </div>
  );
}

function HeaderStat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-brand-gray">{label}</p>
      <p className="mt-1 text-lg font-bold text-brand-ink">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-brand-gray">{hint}</p>}
    </div>
  );
}
