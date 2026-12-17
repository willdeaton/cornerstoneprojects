import { notFound, redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getQuote, getQuoteVersion, listQuoteVersions } from '@/lib/data';
import { getCompanyInfo } from '@/lib/company';
import { dateTime } from '@/lib/format';
import { QuoteDocument } from '../../print/QuoteDocument';
import { VersionToolbar } from './VersionToolbar';

export const dynamic = 'force-dynamic';

/**
 * One saved version of a quote, rendered as the customer document it was.
 *
 * The snapshot is the quote's header and line items exactly as they were
 * saved, so it goes through the same `QuoteDocument` the live print page
 * uses: what this shows is what the PDF would have been that day, with the
 * company details as they are now.
 */
export default async function QuoteVersionPage({
  params,
}: {
  params: Promise<{ id: string; version: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role === 'employee') redirect('/time');

  const { id, version: versionParam } = await params;
  const quoteId = Number(id);
  const version = Number(versionParam);
  if (!Number.isInteger(quoteId) || !Number.isInteger(version) || version < 1) notFound();

  const [quote, saved, versions, company] = await Promise.all([
    getQuote(quoteId),
    getQuoteVersion(quoteId, version),
    listQuoteVersions(quoteId),
    getCompanyInfo(),
  ]);
  if (!quote || !saved) notFound();

  const latest = versions[0]?.version ?? version;
  const isCurrent = version === latest;
  const number = saved.snapshot.quote_number || quote.quote_number || String(quote.id);
  const fileName = `Quote-${number}-v${version}`;

  return (
    <div className="min-h-screen bg-neutral-100">
      <VersionToolbar
        quoteId={quoteId}
        version={version}
        latest={latest}
        snapshot={saved.snapshot}
        company={company}
        fileName={fileName}
      />

      <div className="no-print mx-auto mt-6 max-w-[8.5in] px-4 sm:px-0">
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            isCurrent
              ? 'border-brand-green/40 bg-brand-green/10 text-brand-ink'
              : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          <p className="font-semibold">
            Version {version} of {latest}
            {isCurrent ? ' — this is the current quote' : ' — a previous version of this quote'}
          </p>
          <p className="mt-0.5 text-xs opacity-80">
            Saved {dateTime(saved.created_at)}
            {saved.changed_by_name ? ` by ${saved.changed_by_name}` : ''}
            {saved.summary ? ` · ${saved.summary}` : ''}
          </p>
          {!isCurrent && (
            <p className="mt-1 text-xs opacity-80">
              Shown exactly as it was saved then. The current quote may read differently.
            </p>
          )}
        </div>
      </div>

      <QuoteDocument quote={saved.snapshot} company={company} />
    </div>
  );
}
