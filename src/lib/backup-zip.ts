import 'server-only';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { getBackupData, getInvoiceFile, getProjectFile } from './data';
import { getCompanyInfo } from './company';
import type { BackupPayload } from './backup-types';
import { backupZipName, buildWorkbook, invoicePdfName, projectFileName } from './backup-workbook';

/*
 * The backup ZIP, built on the server. Same data, same workbook and the same
 * file layout as the one Settings → Backup builds in the browser, so the copy
 * that lands in an inbox every month reads exactly like the one pulled by hand:
 *
 *   data.xlsx          every sheet the browser export has
 *   invoices/          each invoice's PDF, id-prefixed
 *   project-files/     every file attached to a project in the range
 *
 * What it does NOT carry is the quotes/ folder of PDFs: those are rendered
 * from the quote data by the browser (@react-pdf/renderer), and the server has no
 * browser. The quotes themselves — every field and every line item — are in
 * the workbook, and the full export with the PDFs is a click away under
 * Settings → Backup, which the email links to for the same month.
 */

/** What went into the zip — the email's summary line and the log line. */
export interface BackupZipSummary {
  quotes: number;
  projects: number;
  invoices: number;
  /** Invoice PDFs actually packed (an invoice may have none on file). */
  invoicePdfs: number;
  timeEntries: number;
  projectFiles: number;
}

export interface BuiltBackupZip {
  /** The file name the browser export would have used for the same range. */
  fileName: string;
  zip: Buffer;
  summary: BackupZipSummary;
}

/** Decode a stored `data:<mime>;base64,<payload>` URL to bytes. */
function dataUrlBytes(dataUrl: string): Buffer {
  const comma = dataUrl.indexOf(',');
  return Buffer.from(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl, 'base64');
}

/**
 * Build the ZIP for an inclusive `[from, to]` date range. Blobs are read one
 * at a time, the way the browser export fetches them, so the payload stays
 * small and a file that can't be read is skipped rather than failing the lot.
 */
export async function buildBackupZip(from: string, to: string): Promise<BuiltBackupZip> {
  const [data, company] = await Promise.all([getBackupData(from, to), getCompanyInfo()]);
  const payload: BackupPayload = {
    ...data,
    company,
    range: { from, to },
    generatedAt: new Date().toISOString(),
  };

  const zip = new JSZip();
  zip.file('data.xlsx', Buffer.from(buildWorkbook(payload, XLSX)));

  let invoicePdfs = 0;
  const withPdfs = data.invoices.filter((inv) => inv.pdf_filename);
  if (withPdfs.length > 0) {
    const folder = zip.folder('invoices')!;
    for (const inv of withPdfs) {
      const file = await getInvoiceFile(inv.id).catch(() => undefined);
      if (!file) continue;
      folder.file(invoicePdfName(inv.id, file.filename), dataUrlBytes(file.data));
      invoicePdfs++;
    }
  }

  let projectFiles = 0;
  if (data.projectFiles.length > 0) {
    const folder = zip.folder('project-files')!;
    for (const f of data.projectFiles) {
      const file = await getProjectFile(f.id).catch(() => undefined);
      if (!file) continue;
      folder.file(projectFileName(f.project_id, f.id, file.filename), dataUrlBytes(file.data));
      projectFiles++;
    }
  }

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    fileName: backupZipName(from, to),
    zip: buffer,
    summary: {
      quotes: data.quotes.length,
      projects: data.projects.length,
      invoices: data.invoices.length,
      invoicePdfs,
      timeEntries: data.timeEntries.length,
      projectFiles,
    },
  };
}
