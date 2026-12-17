/*
 * What an upload is allowed to be, decided from its bytes.
 *
 * The browser's `file.type` is whatever the browser guessed from the file
 * name, and a request can say anything at all. Serving a file back under a
 * type the uploader chose would let an "image" that is really an HTML page
 * run as a page of this app, with the viewer's session. So the type a file is
 * stored and served under comes from its first bytes, and only the kinds of
 * file this app has a reason to hold get in: paperwork and photos.
 *
 * Plain text (CSV, TXT) has no signature; it is accepted only when the bytes
 * look like text, and it is always served as a download, never shown inline.
 * SVG is out altogether: it is an image that can carry scripts.
 */

export interface SniffedType {
  /** The MIME type to store and serve. */
  mime: string;
  /** Whether a browser may show it in the page (images, PDF) or must download it. */
  inline: boolean;
}

/** Everything a project file, quote file or invoice document may be. */
export const UPLOAD_ACCEPT =
  '.pdf,.png,.jpg,.jpeg,.gif,.webp,.heic,.heif,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,image/*,application/pdf';

/** What a receipt attachment may be: a photo, or a PDF. */
export const RECEIPT_ACCEPT = '.pdf,.png,.jpg,.jpeg,.gif,.webp,.heic,.heif,image/*,application/pdf';

function startsWith(buf: Uint8Array, bytes: number[], offset = 0): boolean {
  if (buf.length < offset + bytes.length) return false;
  for (let i = 0; i < bytes.length; i++) if (buf[offset + i] !== bytes[i]) return false;
  return true;
}

function ascii(buf: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...buf.subarray(start, Math.min(end, buf.length)));
}

const OFFICE_ZIP: Record<string, string> = {
  'word/': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'xl/': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'ppt/': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

const EXT_TO_OFFICE: Record<string, string> = {
  docx: OFFICE_ZIP['word/'],
  xlsx: OFFICE_ZIP['xl/'],
  pptx: OFFICE_ZIP['ppt/'],
  doc: 'application/msword',
  xls: 'application/vnd.ms-excel',
  ppt: 'application/vnd.ms-powerpoint',
};

function extension(filename: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(filename);
  return m ? m[1].toLowerCase() : '';
}

/** True when the first few KB read as text: no NUL bytes, mostly printable. */
function looksLikeText(buf: Uint8Array): boolean {
  const sample = buf.subarray(0, 4096);
  if (sample.length === 0) return false;
  let odd = 0;
  for (const b of sample) {
    if (b === 0) return false;
    // Control characters other than tab, LF, CR, FF.
    if (b < 32 && b !== 9 && b !== 10 && b !== 13 && b !== 12) odd++;
  }
  return odd / sample.length < 0.01;
}

/**
 * Work out what a file is from its bytes, or null when it is not something
 * this app accepts. `filename` only ever narrows (which Office format a zip
 * is, whether text is CSV); it can never widen what the bytes allow.
 */
export function sniffUpload(bytes: Uint8Array | Buffer, filename: string): SniffedType | null {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const ext = extension(filename);

  // Images the browser can show. SVG is deliberately absent.
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: 'image/png', inline: true };
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return { mime: 'image/jpeg', inline: true };
  if (startsWith(buf, [0x47, 0x49, 0x46, 0x38])) return { mime: 'image/gif', inline: true };
  if (startsWith(buf, [0x52, 0x49, 0x46, 0x46]) && ascii(buf, 8, 12) === 'WEBP') return { mime: 'image/webp', inline: true };
  if (buf.length >= 12 && ascii(buf, 4, 8) === 'ftyp') {
    const brand = ascii(buf, 8, 12);
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(brand)) return { mime: 'image/heic', inline: true };
    if (/^(avif|avis)$/.test(brand)) return { mime: 'image/avif', inline: true };
  }

  // Paperwork.
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46])) return { mime: 'application/pdf', inline: true };

  // Office Open XML is a zip; which kind is told by the name, falling back to
  // the first entry's path, which the zip's local header carries in the clear.
  if (startsWith(buf, [0x50, 0x4b, 0x03, 0x04])) {
    const byExt = EXT_TO_OFFICE[ext];
    if (byExt && byExt.includes('openxmlformats')) return { mime: byExt, inline: false };
    const head = ascii(buf, 0, 512);
    for (const [path, mime] of Object.entries(OFFICE_ZIP)) {
      if (head.includes(path)) return { mime, inline: false };
    }
    // Some other zip. Not something this app has a use for.
    return null;
  }
  // Old binary Office (doc/xls/ppt) is OLE2; the extension says which.
  if (startsWith(buf, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    const byExt = EXT_TO_OFFICE[ext];
    if (byExt && !byExt.includes('openxmlformats')) return { mime: byExt, inline: false };
    return null;
  }

  // Text: only by extension, only when the bytes agree, and only as a download.
  if ((ext === 'csv' || ext === 'txt') && looksLikeText(buf)) {
    return { mime: ext === 'csv' ? 'text/csv' : 'text/plain', inline: false };
  }

  return null;
}

/** The kinds of upload a receipt may carry: a photo or a PDF. */
export function sniffReceiptUpload(bytes: Uint8Array | Buffer, filename: string): SniffedType | null {
  const t = sniffUpload(bytes, filename);
  if (!t) return null;
  return t.mime.startsWith('image/') || t.mime === 'application/pdf' ? t : null;
}

/** A sentence for the person whose file was refused. */
export const UPLOAD_REFUSED =
  'That file type is not accepted. Upload a PDF, photo (PNG, JPG, GIF, WebP, HEIC), Word, Excel, PowerPoint, CSV or text file.';
