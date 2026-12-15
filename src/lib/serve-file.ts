import 'server-only';
import { NextResponse } from 'next/server';

/*
 * One way to hand a stored upload back to a browser, used by every file route.
 *
 * The rules that matter:
 *   - The Content-Type is what was sniffed at upload time, never a guess, and
 *     `nosniff` tells the browser not to second-guess it either.
 *   - Only an image or a PDF may be shown in the page. Anything else is a
 *     download, whatever the caller asked for: a file served inline at this
 *     origin runs as this origin, and only types that cannot carry a script
 *     get that chance. (SVG can, so it is not an image here.)
 *   - Every response is sandboxed: even a PDF with JavaScript in it gets no
 *     access to the app's cookies or pages from inside the viewer.
 *   - Never cached. These are private records behind a session.
 */

const INLINE_OK = (mime: string) =>
  (mime.startsWith('image/') && mime !== 'image/svg+xml') || mime === 'application/pdf';

/** A stored file: a data: URL and what it was called. */
export interface StoredFile {
  data: string;
  mime: string | null;
  filename: string | null;
}

export function dataUrlBytes(data: string): Buffer {
  const comma = data.indexOf(',');
  return Buffer.from(comma >= 0 ? data.slice(comma + 1) : data, 'base64');
}

/** Build the response for one stored file. `download` forces an attachment. */
export function fileResponse(file: StoredFile, opts: { download?: boolean; fallbackName?: string } = {}) {
  const bytes = dataUrlBytes(file.data);
  const mime = (file.mime || 'application/octet-stream').toLowerCase();
  const inline = !opts.download && INLINE_OK(mime);
  const asciiName = (file.filename || opts.fallbackName || 'file')
    .replace(/[^\x20-\x7E]/g, '_')
    .replace(/["\\\r\n]/g, '_');

  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      'Content-Type': inline ? mime : 'application/octet-stream',
      'Content-Length': String(bytes.length),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${asciiName}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "sandbox; default-src 'none'; frame-ancestors 'self'",
      'Referrer-Policy': 'no-referrer',
    },
  });
}
