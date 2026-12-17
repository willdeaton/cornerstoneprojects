import type html2pdf from 'html2pdf.js';

/*
 * The one html2pdf setup the screenshot-style PDFs come out of: the
 * timesheet (quote PDFs are real vector PDFs — see quotes/[id]/print/QuotePdf.tsx).
 * Letter, portrait, no margin (the documents draw their own), rendered at 2x
 * for crisp text, breaking pages where the CSS says to.
 *
 * `pagebreak` is honoured by the library but missing from the types it
 * ships, hence the cast at the end rather than three object literals that
 * each fail the excess-property check.
 */
// html2pdf() is overloaded; the no-argument call is the one that returns a worker.
type Worker = InstanceType<typeof html2pdf.Worker>;
export type PdfOptions = Parameters<Worker['set']>[0];

export function pdfOptions(fileName?: string): PdfOptions {
  const opts = {
    margin: 0,
    ...(fileName ? { filename: `${fileName}.pdf` } : {}),
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
    jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
    pagebreak: { mode: ['css', 'legacy'] },
  };
  return opts as unknown as PdfOptions;
}
