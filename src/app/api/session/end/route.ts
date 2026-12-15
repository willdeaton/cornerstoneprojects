import { NextResponse } from 'next/server';
import { destroySession, getCurrentUser } from '@/lib/auth';
import { recordAudit } from '@/lib/audit';
import { clientIp } from '@/lib/rate-limit';

export const runtime = 'nodejs';

/**
 * POST /api/session/end — end the current session, and nothing else.
 *
 * The browser's idle tracker (components/IdleTimeout.tsx) calls this and
 * then loads the login screen itself. A plain route rather than a server
 * action on purpose: an action's response re-renders the page it was called
 * from, and a page whose session has just ended answers that with a redirect
 * of its own, racing the browser's. This answers 204 and leaves the browser
 * to go where it was going.
 *
 * Cross-site callers get nothing out of it: the session cookie is SameSite,
 * and the worst this can do is sign somebody out.
 */
export async function POST(req: Request) {
  let reason: 'idle' | 'chosen' = 'chosen';
  try {
    const body = (await req.json()) as { reason?: unknown };
    if (body?.reason === 'idle') reason = 'idle';
  } catch {
    // No body, or not JSON: a chosen sign-out.
  }

  const me = await getCurrentUser();
  await destroySession();
  if (me) {
    void recordAudit({
      kind: reason === 'idle' ? 'logout_idle' : 'logout',
      actorId: me.id,
      email: me.email,
      ip: await clientIp(),
    });
  }
  return new NextResponse(null, { status: 204 });
}
