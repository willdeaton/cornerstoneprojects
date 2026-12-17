'use client';

import { useEffect } from 'react';
import { touchSessionAction } from '@/app/actions/auth';

/**
 * For a screen nobody touches: the office status board at /tv.
 *
 * The app signs an idle person out (see IdleTimeout), and the server refuses
 * a session that has gone quiet. A wall screen is quiet by definition, so
 * while this page is actually on a screen it tells the server it is still
 * wanted, every few minutes. Only while visible: the same page sitting in a
 * background tab on a manager's laptop is not a wall screen, and should not
 * keep that manager's session alive for them.
 */

/** Well inside the server's idle limit, with room for a missed call or two. */
const KEEP_ALIVE_MS = 5 * 60_000;

export function KeepSessionAlive() {
  useEffect(() => {
    const touch = () => {
      if (document.visibilityState !== 'visible') return;
      touchSessionAction().catch(() => {});
    };
    touch();
    const timer = setInterval(touch, KEEP_ALIVE_MS);
    document.addEventListener('visibilitychange', touch);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', touch);
    };
  }, []);
  return null;
}
