const isDev = process.env.NODE_ENV !== 'production';

/*
 * Content Security Policy.
 *
 * Scripts: Next's own bootstrap is inline, and React's hydration data with
 * it, so 'unsafe-inline' has to stay for script-src until the app moves to
 * per-request nonces. What the policy still rules out is the thing an
 * injected script would most want: loading more code from, or sending data
 * to, anywhere but this origin. (Dev adds 'unsafe-eval' for fast refresh.)
 * Styles: Tailwind and the charts set styles inline. Images: logos and file
 * previews come as data: and blob: URLs. Connections: the quote PDF's layout
 * engine (@react-pdf's bundled Yoga) fetches its WebAssembly from a data: URL
 * it carries inline, which is still no network at all. Frames: the timesheet
 * PDF download renders the page into a hidden iframe of its own; nothing
 * from elsewhere.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' data:",
  "worker-src 'self' blob:",
  "frame-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  // Nothing here belongs in somebody else's frame.
  { key: 'X-Frame-Options', value: 'DENY' },
  // A response is what its Content-Type says, never what it looks like.
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Reset links carry their token in the URL; never hand that to another site.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'geolocation=(), microphone=(), payment=(), usb=()' },
  // Only meaningful over HTTPS, which is where production lives.
  ...(isDev
    ? []
    : [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['pg'],
  // Every response, static files included — except the routes that hand back
  // stored uploads and logos, which set a stricter policy of their own
  // (lib/serve-file.ts: sandboxed, nosniff, download unless image or PDF).
  // A header set here replaces the route's, so those paths are left to it.
  async headers() {
    return [
      {
        source: '/((?!api/files/|api/quote-files/|api/invoices/|api/receipts/|api/branding/).*)',
        headers: securityHeaders,
      },
    ];
  },
  experimental: {
    /*
     * File uploads (project files, quote attachments, invoice PDFs) all go
     * through Server Actions, and every one of them allows up to 10 MB per
     * file. Next's default action body limit is 1 MB, which rejected anything
     * larger with a 413 before the action ever ran — so the ceiling here has
     * to clear the 10 MB the actions themselves enforce, with room for the
     * multipart overhead. Files above their own limit are still turned away by
     * the action, with a message, rather than by this.
     */
    serverActions: { bodySizeLimit: '12mb' },
  },
};

export default nextConfig;
