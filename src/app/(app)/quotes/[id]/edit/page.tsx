import { notFound, redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import {
  getQuoteWithItems,
  listCustomersWithContacts,
  listPricingItems,
  listUnits,
  listCategories,
  listQuoteFiles,
  getProject,
  listQuoteVersions,
} from '@/lib/data';
import { PageHeader } from '@/components/ui';
import { Suspense } from 'react';
import Link from 'next/link';
import { OriginBackLink } from '@/components/ListMemory';
import { QuoteBuilder } from '../../QuoteBuilder';
import { ProjectStatusBadge } from '@/components/ui';
import { jobHref } from '@/lib/origins';

export const dynamic = 'force-dynamic';

export default async function EditQuotePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; history?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role === 'employee') redirect('/time');

  const { id } = await params;
  const { saved, history } = await searchParams;
  const numId = Number(id);
  if (!Number.isFinite(numId)) notFound();
  const [quote, customers, pricingItems, units, categories, quoteFiles, versions] =
    await Promise.all([
      getQuoteWithItems(numId),
      listCustomersWithContacts(),
      listPricingItems(),
      listUnits(),
      listCategories(),
      listQuoteFiles(numId),
      listQuoteVersions(numId),
    ]);
  if (!quote) notFound();
  // The job this quote became, for the banner that links the two. One indexed
  // read, and only on a quote that has actually sold.
  const project = quote.project_id != null ? await getProject(quote.project_id) : null;

  return (
    <div>
      <div className="mb-5">
        {/* A quote opened from the job it became goes back to that job
            (`?back=`); otherwise to the Quotes list, tab and all. */}
        <Suspense
          fallback={
            <Link href="/quotes" className="text-sm font-medium text-brand-gray hover:text-brand-ink">
              ← Back to Quotes
            </Link>
          }
        >
          <OriginBackLink
            defaultKey="quotes"
            className="text-sm font-medium text-brand-gray hover:text-brand-ink"
          />
        </Suspense>
      </div>
      <PageHeader title="Edit Quote" subtitle={quote.customer} />
      {project && (
        <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-brand-green/30 bg-brand-green/10 px-4 py-3 text-sm">
          <span className="text-brand-ink">
            <span className="font-semibold">Sold</span> — this quote became{' '}
            <Link
              href={jobHref(project.id, { from: 'quotes' })}
              className="font-semibold text-brand-green-dark underline underline-offset-2 hover:text-brand-ink"
            >
              {project.name}
            </Link>
          </span>
          <ProjectStatusBadge status={project.status} />
          <span className="flex flex-wrap items-center gap-3 sm:ml-auto">
            <Link href={jobHref(project.id, { from: 'quotes', tab: 'schedule' })} className="font-semibold text-brand-green-dark hover:underline">
              Schedule
            </Link>
            {(user.role === 'admin' || user.role === 'manager') && (
              <Link href={jobHref(project.id, { from: 'quotes', tab: 'billing' })} className="font-semibold text-brand-green-dark hover:underline">
                Billing
              </Link>
            )}
            <Link href={jobHref(project.id, { from: 'quotes' })} className="font-semibold text-brand-green-dark hover:underline">
              Open job →
            </Link>
          </span>
        </div>
      )}
      <QuoteBuilder
        quote={quote}
        customers={customers}
        pricingItems={pricingItems}
        units={units}
        categories={categories}
        quoteFiles={quoteFiles}
        versions={versions}
        initialSaved={saved === '1'}
        initialHistoryOpen={history === '1'}
      />
    </div>
  );
}
