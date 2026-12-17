'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BackToList } from '@/components/ListMemory';
import type { QuoteWithItems } from '@/lib/types';
import type { CompanyInfo } from '@/lib/company';
import { quotePdfFileName, renderQuotePdf, saveBlob } from './quote-pdf';

export function PrintToolbar({
  quote,
  company,
  editHref,
}: {
  quote: QuoteWithItems;
  company: CompanyInfo;
  editHref: string;
}) {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * A real PDF — text, rules and all — drawn from the same data as the page
   * below, not a screenshot of it. See `QuotePdf.tsx`.
   */
  async function downloadPdf() {
    setDownloading(true);
    setError(null);
    try {
      saveBlob(await renderQuotePdf(quote, company), quotePdfFileName(quote));
    } catch {
      setError('Could not build the PDF. Please try again.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="no-print sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-black/10 bg-white px-4 py-3">
      <BackToList listKey="quotes" fallback="/quotes" className="btn-secondary">
        ← Back to Quotes
      </BackToList>
      <div className="flex items-center gap-2">
        {error && (
          <p className="text-xs font-medium text-red-700" role="alert">
            {error}
          </p>
        )}
        <Link href={editHref} className="btn-secondary">
          Edit
        </Link>
        <button type="button" className="btn-primary" onClick={downloadPdf} disabled={downloading}>
          {downloading ? 'Preparing…' : 'Download PDF'}
        </button>
      </div>
    </div>
  );
}
