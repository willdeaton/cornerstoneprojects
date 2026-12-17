'use client';

import { useEffect, useRef, useState } from 'react';
import { touchSessionAction } from '@/app/actions/auth';
import {
  ACTIVITY_REPORT_INTERVAL_MS,
  IDLE_TIMEOUT_MS,
  IDLE_WARNING_MS,
} from '@/lib/session-policy';
import { useEnterTransition } from './useEnterTransition';

/*
 * Signs an idle person out, with a minute's warning first.
 *
 * Idle means no pointer, keyboard, touch or scroll input anywhere in the app
 * for IDLE_TIMEOUT_MS. The last moment of activity lives in localStorage, so
 * every open tab of the app shares it: working in one tab keeps the others
 * signed in, and when one tab signs out the rest follow. The clock is wall
 * time, not a running timer, so a laptop that was shut for an hour is signed
 * out the moment it wakes, however long its timers were paused.
 *
 * One minute before the end a dialog asks whether the person is still here.
 * From then on only its button counts: a nudge of the mouse on the way past
 * should not quietly extend a session nobody is using. The dialog cannot be
 * dismissed by clicking around it or pressing Escape for the same reason.
 *
 * The server keeps its own idle check (lib/auth.ts getCurrentUser), fed by
 * touchSessionAction at most once a minute from here. That is what makes the
 * timeout real: a browser that was closed, crashed or had its scripts stopped
 * never runs the sign-out below, and its session has to die all the same.
 */

/** When the person last did something, as a Unix ms timestamp. Shared across tabs. */
const LAST_ACTIVE_KEY = 'cs-idle-last-active';
/** When a tab last told the server about activity. Shared so one tab speaks for all. */
const LAST_REPORTED_KEY = 'cs-idle-last-reported';
/** Written when a tab signs the person out, so the other tabs leave at once. */
const SIGNED_OUT_KEY = 'cs-idle-signed-out';

const ACTIVITY_EVENTS: (keyof WindowEventMap)[] = [
  'pointerdown',
  'pointermove',
  'keydown',
  'touchstart',
  'wheel',
  'scroll',
];

/**
 * End the session on the server. A fetch to a plain route, not a server
 * action: an action's response re-renders the page it was called from, and
 * a page whose session has just ended answers with a redirect of its own,
 * which would race the navigation the caller is about to make.
 */
function endSession(reason: 'idle' | 'chosen'): Promise<unknown> {
  return fetch('/api/session/end', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
    keepalive: true,
  });
}

function readStamp(key: string): number {
  const v = Number(localStorage.getItem(key));
  return Number.isFinite(v) && v > 0 ? v : 0;
}

export function IdleTimeout() {
  /** Seconds until sign-out while the warning is up; null when it is not. */
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const warningRef = useRef(false);
  const leavingRef = useRef(false);

  useEffect(() => {
    const leave = (why: 'timeout' | 'chosen') => {
      if (leavingRef.current) return;
      leavingRef.current = true;
      localStorage.setItem(SIGNED_OUT_KEY, String(Date.now()));
      const go = () => window.location.replace(why === 'timeout' ? '/login?timeout=1' : '/login');
      // Whether or not the server could be reached, the browser leaves: the
      // server refuses an idle session on its own, so nothing is lost either way.
      endSession(why === 'timeout' ? 'idle' : 'chosen').then(go, go);
    };

    const report = () => {
      localStorage.setItem(LAST_REPORTED_KEY, String(Date.now()));
      touchSessionAction().catch(() => {
        // A failed report is not news here: the next tick tries again, and
        // the worst case is the server's own idle check doing its job.
      });
    };

    const tick = () => {
      if (leavingRef.current) return;
      const now = Date.now();
      const lastActive = readStamp(LAST_ACTIVE_KEY);
      const remaining = lastActive + IDLE_TIMEOUT_MS - now;

      if (remaining <= 0) {
        leave('timeout');
        return;
      }
      if (remaining <= IDLE_WARNING_MS) {
        warningRef.current = true;
        setSecondsLeft(Math.ceil(remaining / 1000));
      } else {
        warningRef.current = false;
        setSecondsLeft(null);
      }

      // Tell the server when there has been activity since the last report,
      // and not more than once a minute from all the tabs together.
      const lastReported = readStamp(LAST_REPORTED_KEY);
      if (lastActive > lastReported && now - lastReported >= ACTIVITY_REPORT_INTERVAL_MS) {
        report();
      }
    };

    // Writes are throttled to one a second: pointermove alone fires far more
    // often than that, and a timestamp accurate to the second is plenty.
    let lastWrite = 0;
    const onActivity = () => {
      // Once the warning is up, only its button says "still here".
      if (warningRef.current || leavingRef.current) return;
      const now = Date.now();
      if (now - lastWrite < 1000) return;
      lastWrite = now;
      localStorage.setItem(LAST_ACTIVE_KEY, String(now));
    };

    // Another tab signed out: go too. Another tab's activity needs no handler;
    // the next tick reads it.
    const onStorage = (e: StorageEvent) => {
      if (e.key === SIGNED_OUT_KEY && e.newValue) {
        if (leavingRef.current) return;
        leavingRef.current = true;
        // The tab that signed out is still waiting on the server when this
        // fires. Going straight to the login screen would find the session
        // alive, be bounced back into the app, and end up signed out on a
        // page with no explanation. So end the session from here as well,
        // which is a no-op once the other tab's request has landed.
        const go = () => window.location.replace('/login?timeout=1');
        endSession('idle').then(go, go);
      }
    };

    // Coming back to the tab is the moment a sleeping laptop finds out how
    // long it slept, so check straight away rather than at the next tick.
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };

    // Arriving on a signed-in page is activity: the person just got here, and
    // a stale stamp from before an earlier sign-out must not end a fresh
    // session on its first tick.
    localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
    localStorage.removeItem(SIGNED_OUT_KEY);
    tick();

    for (const ev of ACTIVITY_EVENTS) {
      window.addEventListener(ev, onActivity, { capture: true, passive: true });
    }
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(tick, 1000);

    return () => {
      clearInterval(timer);
      for (const ev of ACTIVITY_EVENTS) {
        window.removeEventListener(ev, onActivity, { capture: true });
      }
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const stay = () => {
    warningRef.current = false;
    const now = Date.now();
    localStorage.setItem(LAST_ACTIVE_KEY, String(now));
    localStorage.setItem(LAST_REPORTED_KEY, String(now));
    setSecondsLeft(null);
    // Straight to the server, not on the next minute: the person has just
    // said they are here, and the session's clock should say the same.
    touchSessionAction().catch(() => {});
  };

  const signOutNow = () => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    localStorage.setItem(SIGNED_OUT_KEY, String(Date.now()));
    const go = () => window.location.replace('/login');
    endSession('chosen').then(go, go);
  };

  return <IdleWarningDialog secondsLeft={secondsLeft} onStay={stay} onSignOut={signOutNow} />;
}

function IdleWarningDialog({
  secondsLeft,
  onStay,
  onSignOut,
}: {
  secondsLeft: number | null;
  onStay: () => void;
  onSignOut: () => void;
}) {
  const open = secondsLeft !== null;
  const { render, state } = useEnterTransition(open);
  const stayRef = useRef<HTMLButtonElement>(null);
  // Holds the last count through the exit transition, so the dialog does not
  // blink to a blank number on its way out.
  const shown = useRef(0);
  if (secondsLeft !== null) shown.current = secondsLeft;

  useEffect(() => {
    if (!open) return;
    // Focus the safe answer, so Enter or Space keeps the person signed in.
    stayRef.current?.focus();
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  if (!render) return null;

  const s = shown.current;
  const clock = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  return (
    // Above every other modal (z-50): whatever was open, this is the question now.
    <div className="no-print fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div aria-hidden data-state={state} className="anim-scrim fixed inset-0 bg-brand-ink/40 backdrop-blur-[2px]" />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="idle-warning-title"
        aria-describedby="idle-warning-body"
        data-state={state}
        className="anim-modal relative w-full max-w-md rounded-xl border border-surface-line bg-white shadow-modal"
      >
        <div className="border-b border-surface-line px-6 py-4">
          <h3 id="idle-warning-title" className="brand-heading text-base text-brand-ink">
            Are you still there?
          </h3>
        </div>
        <div className="px-6 py-5">
          <p id="idle-warning-body" className="text-sm text-brand-gray">
            You&rsquo;ve been inactive for a while. For security, you&rsquo;ll be signed out
            automatically in{' '}
            <span className="font-semibold tabular-nums text-brand-ink" aria-live="polite">
              {clock}
            </span>
            .
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn-secondary" onClick={onSignOut}>
              Sign out now
            </button>
            <button ref={stayRef} type="button" className="btn-primary" onClick={onStay}>
              I&rsquo;m still here
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
