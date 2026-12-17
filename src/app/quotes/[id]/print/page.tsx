import { notFound, redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getQuoteWithItems } from '@/lib/data';
import { getCompanyInfo } from '@/lib/company';
import { IdleTimeout } from '@/components/IdleTimeout';
import { PrintToolbar } from './PrintButton';
import { QuoteDocument } from './QuoteDocument';

export const dynamic = 'force-dynamic';

export default async function QuotePrintPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role === 'employee') redirect('/time');

  const { id } = await params;
  const numId = Number(id);
  if (!Number.isFinite(numId)) notFound();
  const quote = await getQuoteWithItems(numId);
  if (!quote) notFound();

  const company = await getCompanyInfo();

  return (
    <div className="min-h-screen bg-neutral-100">
      <PrintToolbar quote={quote} company={company} editHref={`/quotes/${quote.id}/edit`} />
      <QuoteDocument quote={quote} company={company} />
      <IdleTimeout />
    </div>
  );
}
