/**
 * Backup routine behind the Settings → Backup panel. Fetches the date-range data, builds a
 * multi-sheet workbook, renders every quote to PDF, gathers project files and
 * packages the lot into a ZIP that downloads in the browser.
 *
 * Everything runs client-side, so this lives in a client module imported by
 * the panel. The workbook itself and the zip's naming rules live in
 * lib/backup-workbook.ts, shared with the server-side month-end backup email
 * (lib/backup-zip.ts). Quote PDFs come out of the same vector renderer the
 * print page's Download button uses (quotes/[id]/print/quote-pdf.tsx).
 */
import type { BackupPayload } from '@/lib/backup-types';
import {
  backupZipName,
  buildWorkbook,
  invoicePdfName,
  projectFileName,
  safeName,
} from '@/lib/backup-workbook';

/** ISO date (YYYY-MM-DD) in the browser's local time. */
export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

/**
 * Fetch, build and download a backup ZIP for the `[from, to]` date range.
 * `onProgress` receives human-readable status updates; the returned string is a
 * short summary of what was included. Throws on any failure.
 */
export async function runBackup(
  from: string,
  to: string,
  onProgress: (message: string) => void = () => {}
): Promise<string> {
  onProgress('Gathering data…');
  const res = await fetch(`/api/backup?from=${from}&to=${to}`);
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ?? `Export failed (${res.status}).`);
  }
  const data: BackupPayload = await res.json();

  // Heavy libraries loaded on demand (not in the page's initial bundle).
  const XLSX = await import('xlsx');
  const JSZip = (await import('jszip')).default;

  const zip = new JSZip();
  zip.file('data.xlsx', buildWorkbook(data, XLSX));

  // Render each quote to PDF client-side — the same vector PDF the quote's own
  // Download button produces, out of the same pipeline (see quote-pdf.tsx).
  if (data.quotes.length > 0) {
    const { renderQuotePdf } = await import('@/app/quotes/[id]/print/quote-pdf');
    const quotesFolder = zip.folder('quotes')!;
    // Guarantee unique names: quote numbers can repeat (or be blank), which
    // would otherwise overwrite an earlier quote's PDF inside the zip.
    const usedNames = new Set<string>();
    for (let i = 0; i < data.quotes.length; i++) {
      const q = data.quotes[i];
      onProgress(`Rendering quote PDFs… (${i + 1} of ${data.quotes.length})`);
      const blob = await renderQuotePdf(q, data.company);
      const base = `Quote-${safeName(String(q.quote_number || q.id))}`;
      const name = usedNames.has(base) ? `${base}-${q.id}` : base;
      usedNames.add(name);
      quotesFolder.file(`${name}.pdf`, blob);
    }
  }

  // The invoice PDFs — the paperwork behind the Invoices sheet, fetched one at
  // a time for the same reason the project files are.
  const withPdfs = data.invoices.filter((inv) => inv.pdf_filename);
  if (withPdfs.length > 0) {
    const invoiceFolder = zip.folder('invoices')!;
    for (let i = 0; i < withPdfs.length; i++) {
      const inv = withPdfs[i];
      onProgress(`Adding invoice PDFs… (${i + 1} of ${withPdfs.length})`);
      const pdfRes = await fetch(`/api/invoices/${inv.id}/pdf?download=1`);
      if (!pdfRes.ok) continue; // skip one that can't be read rather than failing the backup
      invoiceFolder.file(invoicePdfName(inv.id, inv.pdf_filename!), await pdfRes.blob());
    }
  }

  // Attached project files (fetched individually so the JSON stays small).
  if (data.projectFiles.length > 0) {
    const filesFolder = zip.folder('project-files')!;
    for (let i = 0; i < data.projectFiles.length; i++) {
      const f = data.projectFiles[i];
      onProgress(`Adding project files… (${i + 1} of ${data.projectFiles.length})`);
      const fileRes = await fetch(`/api/files/${f.id}?download=1`);
      if (!fileRes.ok) continue; // skip a file that can't be read rather than failing the whole backup
      const blob = await fileRes.blob();
      filesFolder.file(projectFileName(f.project_id, f.id, f.filename), blob);
    }
  }

  onProgress('Packaging ZIP…');
  const out = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(out);
  const a = document.createElement('a');
  a.href = url;
  a.download = backupZipName(from, to);
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  return (
    `Backup ready — ${data.quotes.length} quote${data.quotes.length === 1 ? '' : 's'}, ` +
    `${data.projects.length} project${data.projects.length === 1 ? '' : 's'}, ` +
    `${data.timeEntries.length} time entr${data.timeEntries.length === 1 ? 'y' : 'ies'}.`
  );
}
