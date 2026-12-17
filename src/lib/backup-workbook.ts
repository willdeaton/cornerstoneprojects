/**
 * The backup workbook and the zip's file-naming rules, shared by the browser
 * (Settings → Backup, the monthly reminder) and the server (the month-end
 * backup email). No `server-only` import and no DOM access: the `xlsx` module
 * is passed in so the client can load it lazily at download time while the
 * server imports it outright.
 */
import { richTextToPlain } from './richtext';
import type { BackupPayload } from './backup-types';
import {
  billingSummary,
  BILLING_STAGE_LABELS,
  EMPTY_TALLY,
  type InvoiceTally,
} from './billing';

/** Make a string safe to use as a file name inside the zip. */
export function safeName(s: string): string {
  return s.replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').trim() || 'file';
}

/** The name an invoice's PDF gets inside the zip — id-prefixed so two invoices
 *  that were both scanned as "invoice.pdf" can't collide. */
export function invoicePdfName(invoiceId: number, filename: string): string {
  return `${invoiceId}-${safeName(filename)}`;
}

/** Build the multi-sheet workbook and return it as an ArrayBuffer. The `xlsx`
 *  module is passed in so it can be lazily imported at download time rather
 *  than bundled into the page's initial load. */
export function buildWorkbook(data: BackupPayload, XLSX: typeof import('xlsx')): ArrayBuffer {
  const wb = XLSX.utils.book_new();

  const addSheet = (name: string, rows: Record<string, unknown>[]) => {
    // json_to_sheet on an empty array yields an empty sheet, which is fine —
    // the tab still documents that the section had no rows in this range.
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, name);
  };

  addSheet(
    'Quotes',
    data.quotes.map((q) => ({
      'Quote Number': q.quote_number ?? '',
      Customer: q.customer,
      Project: q.project_name ?? '',
      Category: q.category ?? '',
      Status: q.status,
      'Bid Value': q.bid_value,
      'Date Received': q.date_received ?? '',
      'Issue Date': q.issue_date ?? '',
      'Valid Until': q.valid_until ?? '',
      'Tax Rate %': (q.tax_rate || 0) * 100,
      'Markup %': (q.markup_rate || 0) * 100,
      'Prepared By': q.prepared_by ?? '',
      Notes: q.notes ?? '',
      Created: q.created_at,
    }))
  );

  addSheet(
    'Quote Line Items',
    data.quotes.flatMap((q) =>
      q.line_items.map((li) => ({
        'Quote Number': q.quote_number ?? String(q.id),
        Kind: li.kind,
        // Which pricing option the line belongs to, blank for base lines.
        Option: li.option_group ?? '',
        Description: richTextToPlain(li.description),
        Qty: li.quantity,
        Unit: li.unit ?? '',
        'Unit Price': li.unit_price,
        Amount: li.amount ?? '',
        'Markup %': (li.markup_rate || 0) * 100,
        'Cost Type': li.cost_type ?? '',
      }))
    )
  );

  // The billing stage is derived, so the backup works it out the same way the
  // app does rather than reading a column that doesn't exist.
  const talliesByProject = new Map<number, InvoiceTally>();
  for (const inv of data.invoices) {
    const t = talliesByProject.get(inv.project_id) ?? { ...EMPTY_TALLY };
    const sent = inv.billed || inv.paid;
    talliesByProject.set(inv.project_id, {
      count: t.count + 1,
      billedCount: t.billedCount + (sent ? 1 : 0),
      paidCount: t.paidCount + (inv.paid ? 1 : 0),
      invoiced: t.invoiced + inv.amount,
      billed: t.billed + (sent ? inv.amount : 0),
      paid: t.paid + (inv.paid ? inv.amount : 0),
    });
  }

  addSheet(
    'Projects',
    data.projects.map((p) => {
      const billing = billingSummary(p, talliesByProject.get(p.id) ?? EMPTY_TALLY);
      return {
        Name: p.name,
        Customer: p.customer,
        'Quote Number': p.quote_number ?? '',
        Category: p.category ?? '',
        Value: p.value,
        Status: p.status,
        'Progress %': p.progress,
        Location: p.location ?? '',
        'Start Date': p.start_date ?? '',
        'End Date': p.end_date ?? '',
        'Due Date': p.due_date ?? '',
        Completed: p.completed_at ?? '',
        'On Hold': p.on_hold ? p.on_hold_reason || 'Yes' : '',
        'On Hold Since': p.on_hold_since ?? '',
        // The job's own PO — the paperwork billing was authorized by, which the
        // per-invoice column can only show once an invoice exists.
        'PO #': p.po_number ?? '',
        'PO Amount': p.po_amount ?? '',
        'PO Received': p.po_date ?? '',
        'PO Status': p.po_number ? 'Received' : p.po_status === 'awaiting' ? 'Awaiting PO' : p.po_status === 'none' ? 'No PO' : '',
        'Bill To': p.billing_contact_name ?? '',
        'Bill To Email': p.billing_contact_email ?? '',
        'Billing Stage': BILLING_STAGE_LABELS[billing.stage],
        Invoiced: billing.invoiced,
        'Left to Bill': Math.max(0, billing.leftToBill),
        Paid: billing.paid,
        Outstanding: billing.outstanding,
        'Billing Hold': p.billing_hold ? p.billing_hold_reason || 'Yes' : '',
        'Billing Closed': p.billing_closed_at ?? '',
        Created: p.created_at,
      };
    })
  );

  const projectName = new Map(data.projects.map((p) => [p.id, p.name]));

  addSheet(
    'Invoices',
    data.invoices.map((inv) => ({
      Project: projectName.get(inv.project_id) ?? `#${inv.project_id}`,
      'Invoice #': inv.invoice_number ?? '',
      'PO #': inv.po_number ?? '',
      Amount: inv.amount,
      Sent: inv.billed ? 'Yes' : 'No',
      'Date Sent': inv.sent_on ?? '',
      Paid: inv.paid ? 'Yes' : 'No',
      // Names the file in the zip's invoices/ folder, so a row in the sheet
      // and the document it went out on can be matched up.
      'Invoice PDF': inv.pdf_filename ? invoicePdfName(inv.id, inv.pdf_filename) : '',
      Created: inv.created_at,
    }))
  );

  addSheet(
    'Project Notes',
    data.notes.map((n) => ({
      Project: projectName.get(n.project_id) ?? `#${n.project_id}`,
      Author: n.author_name,
      Note: n.body,
      Created: n.created_at,
    }))
  );

  addSheet(
    'Time Entries',
    data.timeEntries.map((t) => ({
      Employee: t.user_name,
      Project: t.project_name ?? '',
      Customer: t.customer ?? '',
      'Clock In': t.clock_in,
      'Clock Out': t.clock_out ?? '',
      'Break (min)': t.break_minutes,
      'Net Hours': Math.round(t.net_hours * 100) / 100,
      Paid: t.paid ? 'Yes' : 'No',
      Note: t.note ?? '',
    }))
  );

  addSheet(
    'Customers',
    data.customers.map((c) => ({
      Name: c.name,
      Abbreviation: c.abbreviation ?? '',
      Residential: c.residential ? 'Yes' : 'No',
      Region: c.region ?? '',
      Status: c.status,
      Address: c.address ?? '',
      City: c.city ?? '',
      State: c.state ?? '',
      Zip: c.zip ?? '',
      Phone: c.phone ?? '',
      Email: c.email ?? '',
      'Billing Address': c.billing_address ?? '',
      'Site Address': c.site_address ?? '',
      Terms: c.terms ?? '',
      'Tax Code': c.tax_code ?? '',
      'Out of Town': c.out_of_town ? 'Yes' : 'No',
      Contacts: c.contacts
        .map((ct) =>
          [ct.name, ct.title, ct.email, ct.phone, ct.mobile, ct.is_main ? 'main' : null]
            .filter(Boolean)
            .join(' / ')
        )
        .join('; '),
      Notes: c.notes ?? '',
    }))
  );

  addSheet(
    'Pricing',
    data.pricing.map((p) => ({
      Description: p.description,
      Unit: p.unit ?? '',
      'Unit Price': p.unit_price,
      Category: p.category ?? '',
    }))
  );

  addSheet(
    'Schedule',
    data.schedule.map((s) => ({
      Project: s.project_name,
      Phase: s.phase,
      Start: s.start_date,
      End: s.end_date,
      'Daily Start Time': s.start_time,
      'Daily Shift': s.shift,
      'Working Days': s.working_days,
      Status: s.status,
      Follows: s.follows,
      Subcontractor: s.subcontractor,
      'Crew Needed / Day': s.crew_needed,
      'Crew Days Booked': s.crew_days_booked,
      Crew: s.crew,
      Notes: s.notes ?? '',
    }))
  );

  addSheet(
    'Subcontractors',
    data.subcontractors.map((s) => ({
      Name: s.name,
      Trade: s.trade ?? '',
      Contact: s.contact_name ?? '',
      Email: s.email ?? '',
      Phone: s.phone ?? '',
      Active: s.active ? 'Yes' : 'No',
      Notes: s.notes ?? '',
    }))
  );

  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

/** The name a project file gets inside the zip's project-files/ folder —
 *  project- and id-prefixed so two uploads with the same name can't collide. */
export function projectFileName(projectId: number, fileId: number, filename: string): string {
  return `${projectId}-${fileId}-${safeName(filename)}`;
}

/** The zip's own file name for a `[from, to]` range. */
export function backupZipName(from: string, to: string): string {
  return `cornerstone-backup_${from}_to_${to}.zip`;
}
