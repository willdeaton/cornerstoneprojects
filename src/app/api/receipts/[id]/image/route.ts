import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { fileResponse } from '@/lib/serve-file';
import { getReceiptImage } from '@/lib/data';

export const runtime = 'nodejs';

/**
 * The photo attached to one receipt.
 *
 * Gated to the billing roles rather than to "not an employee", which is the
 * line project files draw: what a job cost is billing information, and the
 * Receipts tab has the same narrower audience the Billing tab does.
 *
 * `?size=thumb` serves the small browser-made copy instead of the original.
 * The table asks for that one — thirty full photos through a no-store route to
 * draw thumbnails 40px wide is megabytes nobody needs.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (user.role !== 'admin' && user.role !== 'manager') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  const img = await getReceiptImage(Number(id));
  // Also the answer for a receipt that exists but has no photo on it.
  if (!img) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const url = new URL(req.url);
  const wantThumb = url.searchParams.get('size') === 'thumb' && !!img.thumb;
  const download = url.searchParams.get('download') === '1';
  // The thumbnail is always the JPEG the browser encoded, whatever the original was.
  return fileResponse(
    wantThumb
      ? { data: img.thumb!, mime: 'image/jpeg', filename: img.filename }
      : { data: img.data, mime: img.mime, filename: img.filename },
    { download, fallbackName: 'receipt' }
  );
}
