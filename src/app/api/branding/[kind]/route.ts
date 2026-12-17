import { NextResponse } from 'next/server';
import { getLogo, type LogoKind } from '@/lib/branding-store';
import { DEFAULT_LOGO } from '@/lib/branding';

export const runtime = 'nodejs';

const KINDS: LogoKind[] = ['full', 'icon', 'estimate'];

/**
 * GET /api/branding/<kind>?v=<upload time>
 *
 * Serves an uploaded logo as a plain image so the browser can cache it, instead
 * of every page carrying the logo inline as base64. Public on purpose: the same
 * logo sits on the sign-in and password screens. The URL carries the upload
 * time (see getBrandingUrls), so a response can be kept for a year — a new
 * upload is a new URL.
 */
export async function GET(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!(KINDS as string[]).includes(kind)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const logo = await getLogo(kind as LogoKind);
  if (!logo) {
    // Nothing uploaded in this slot. The wide logo has a committed default; the
    // other slots fall back in getBrandingUrls() and never link here.
    if (kind === 'full') return NextResponse.redirect(new URL(DEFAULT_LOGO, req.url), 302);
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const etag = `"${new Date(logo.updatedAt).getTime()}-${logo.bytes.length}"`;
  if (req.headers.get('if-none-match') === etag) {
    return new NextResponse(null, { status: 304, headers: { ETag: etag } });
  }

  const versioned = new URL(req.url).searchParams.has('v');
  return new NextResponse(new Uint8Array(logo.bytes), {
    status: 200,
    headers: {
      'Content-Type': logo.mime,
      'Content-Length': String(logo.bytes.length),
      ETag: etag,
      // A logo is a picture. Opened in a tab of its own it gets no script and
      // no origin — which matters for SVG, the one image format that can
      // carry both.
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "sandbox; default-src 'none'; frame-ancestors 'self'",
      'Content-Disposition': 'inline',
      // A versioned URL never changes meaning; an unversioned one is re-checked.
      'Cache-Control': versioned
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=0, must-revalidate',
    },
  });
}
