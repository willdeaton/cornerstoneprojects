'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BackToList } from '@/components/ListMemory';
import { downloadQuotePdf } from './pdf';

export function PrintToolbar({ editHref, fileName }: { editHref: string; fileName: string }) {
  const [downloading, setDownloading] = useState(false);

  async function downloadPdf() {
    setDownloading(true);
    try {
      await downloadQuotePdf(fileName);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="no-print sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-black/10 bg-white px-4 py-3">
      <BackToList listKey="quotes" fallback="/quotes" className="btn-secondary">
        ← Back to Quotes
      </BackToList>
      <div className="flex gap-2">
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
