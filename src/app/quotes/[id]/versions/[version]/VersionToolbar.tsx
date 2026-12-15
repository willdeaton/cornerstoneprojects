'use client';

import { useState } from 'react';
import Link from 'next/link';
import { downloadQuotePdf } from '../../print/pdf';

/**
 * The bar above a saved version: back to the quote's history, step to the
 * version before or after, and save this version as a PDF — so the quote as
 * it was sent in March can be put in front of the customer again in April.
 */
export function VersionToolbar({
  quoteId,
  version,
  latest,
  fileName,
}: {
  quoteId: number;
  version: number;
  latest: number;
  fileName: string;
}) {
  const [downloading, setDownloading] = useState(false);

  async function downloadPdf() {
    setDownloading(true);
    try {
      await downloadQuotePdf(fileName);
    } finally {
      setDownloading(false);
    }
  }

  const prev = version > 1 ? version - 1 : null;
  const next = version < latest ? version + 1 : null;

  return (
    <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-black/10 bg-white px-4 py-3">
      <Link href={`/quotes/${quoteId}/edit?history=1`} className="btn-secondary">
        ← Back to Quote
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <span className="segmented">
          {prev ? (
            <Link href={`/quotes/${quoteId}/versions/${prev}`} className="segment">
              ‹ v{prev}
            </Link>
          ) : (
            <span className="segment opacity-40">‹ Older</span>
          )}
          <span className="segment segment-on tnum">v{version}</span>
          {next ? (
            <Link href={`/quotes/${quoteId}/versions/${next}`} className="segment">
              v{next} ›
            </Link>
          ) : (
            <span className="segment opacity-40">Newer ›</span>
          )}
        </span>
        {version !== latest && (
          <Link href={`/quotes/${quoteId}/print`} className="btn-secondary">
            View current
          </Link>
        )}
        <button type="button" className="btn-primary" onClick={downloadPdf} disabled={downloading}>
          {downloading ? 'Preparing…' : 'Download PDF'}
        </button>
      </div>
    </div>
  );
}
