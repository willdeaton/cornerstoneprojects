'use client';

import type { QuoteWithItems } from '@/lib/types';
import type { CompanyInfo } from '@/lib/company';
import type { PdfLogo } from './QuotePdf';

/**
 * Render a quote to a PDF file, in the browser. The one entry point for both
 * the Download PDF button and the backup export, so every quote PDF comes out
 * of the same pipeline.
 *
 * Loaded lazily: the renderer is a sizeable bundle that only the people
 * pressing Download ever need.
 */
export async function renderQuotePdf(quote: QuoteWithItems, company: CompanyInfo): Promise<Blob> {
  const [{ pdf }, { QuotePdfDocument }, logo] = await Promise.all([
    import('@react-pdf/renderer'),
    import('./QuotePdf'),
    loadLogo(company.logo),
  ]);
  return pdf(<QuotePdfDocument quote={quote} company={company} logo={logo} />).toBlob();
}

/** The file name a quote's PDF is saved under. */
export function quotePdfFileName(quote: Pick<QuoteWithItems, 'id' | 'quote_number'>): string {
  return `Quote-${quote.quote_number || quote.id}.pdf`;
}

/** Hand a blob to the browser as a download. */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoked on the next tick — some browsers cancel a download whose URL is
  // gone before the click has been handled.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The logo's box on the page, in points: the screen's h-14 / max-w-[220px]. */
const LOGO_MAX_HEIGHT = 42;
const LOGO_MAX_WIDTH = 165;

/**
 * Fetch the company logo and hand it over as a PNG sized for the page.
 *
 * A PDF can embed PNG and JPEG and nothing else, but Settings accepts SVG and
 * WebP too — so the image is drawn onto a canvas, which decodes whatever the
 * browser can, and read back as PNG. Drawn at several times the printed size so
 * it stays crisp. Any failure (a missing upload, an SVG with no intrinsic size,
 * a tainted canvas) prints the document without a logo rather than not at all.
 */
async function loadLogo(src: string): Promise<PdfLogo | null> {
  try {
    const img = document.createElement('img');
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('logo failed to load'));
      img.src = new URL(src, window.location.href).href;
    });
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) return null;

    let height = LOGO_MAX_HEIGHT;
    let width = (height * w) / h;
    if (width > LOGO_MAX_WIDTH) {
      width = LOGO_MAX_WIDTH;
      height = (width * h) / w;
    }

    const scale = 4;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { src: canvas.toDataURL('image/png'), width, height };
  } catch {
    return null;
  }
}
