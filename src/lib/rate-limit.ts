import 'server-only';
import { headers } from 'next/headers';

/*
 * Sliding-window rate limits for the unauthenticated doors: sign-in,
 * "forgot password" and the emailed reset. Each key keeps the timestamps of
 * its recent hits; a hit over the limit is refused with how long to wait.
 *
 * The windows live in process memory. That is the right size for this app,
 * which runs as one instance: nothing to deploy, nothing that can fall over,
 * and a restart clears nothing an attacker could use beyond a few minutes of
 * attempts. Running several instances behind one hostname would give each
 * its own counter; move the store to Postgres then.
 */

interface Window {
  hits: number[];
}

const g = globalThis as unknown as { __csRateLimit?: Map<string, Window> };
const store = (g.__csRateLimit ??= new Map<string, Window>());

export interface Limit {
  /** Hits allowed inside the window. */
  max: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

export interface LimitResult {
  ok: boolean;
  /** Seconds until the next hit would be allowed; 0 when ok. */
  retryAfterSec: number;
}

/** Record a hit against `key` and say whether it was inside the limit. */
export function hit(key: string, limit: Limit): LimitResult {
  const now = Date.now();
  const w = store.get(key) ?? { hits: [] };
  w.hits = w.hits.filter((t) => now - t < limit.windowMs);
  if (w.hits.length >= limit.max) {
    store.set(key, w);
    const oldest = w.hits[0];
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((oldest + limit.windowMs - now) / 1000)) };
  }
  w.hits.push(now);
  store.set(key, w);
  sweep(now);
  return { ok: true, retryAfterSec: 0 };
}

/** Look without recording: is `key` currently over its limit? */
export function isLimited(key: string, limit: Limit): LimitResult {
  const now = Date.now();
  const w = store.get(key);
  if (!w) return { ok: true, retryAfterSec: 0 };
  const hits = w.hits.filter((t) => now - t < limit.windowMs);
  if (hits.length >= limit.max) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((hits[0] + limit.windowMs - now) / 1000)) };
  }
  return { ok: true, retryAfterSec: 0 };
}

/** Forget a key: a successful sign-in clears that account's failure count. */
export function clear(key: string): void {
  store.delete(key);
}

/* Drop keys nobody has hit for a while, so the map cannot grow without end. */
const SWEEP_EVERY_MS = 5 * 60_000;
const STALE_MS = 60 * 60_000;
let lastSweep = 0;
function sweep(now: number) {
  if (now - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now;
  for (const [key, w] of store) {
    const newest = w.hits[w.hits.length - 1] ?? 0;
    if (now - newest > STALE_MS) store.delete(key);
  }
}

/**
 * The caller's address, for per-IP limits. Behind the platform's proxy the
 * real address is the first entry of X-Forwarded-For; with no proxy there is
 * no header, and every caller shares one bucket, which only makes the limit
 * stricter, never looser.
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const fwd = h.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim() || 'unknown';
  return h.get('x-real-ip')?.trim() || 'unknown';
}

/** The limits themselves, in one place. */
export const LIMITS = {
  /** Failed sign-ins for one account before it is locked for the window. */
  loginPerAccount: { max: 8, windowMs: 15 * 60_000 } satisfies Limit,
  /** Sign-in attempts, good or bad, from one address. */
  loginPerIp: { max: 40, windowMs: 15 * 60_000 } satisfies Limit,
  /** Reset emails for one address: enough to retry, not enough to flood an inbox. */
  forgotPerAccount: { max: 3, windowMs: 60 * 60_000 } satisfies Limit,
  /** Reset requests from one address, whatever the account. */
  forgotPerIp: { max: 10, windowMs: 60 * 60_000 } satisfies Limit,
  /** Reset-link submissions from one address: a token is 256 random bits, this is for form. */
  resetPerIp: { max: 10, windowMs: 15 * 60_000 } satisfies Limit,
};

/** "Try again in 4 minutes", for a form message. */
export function retryText(sec: number): string {
  if (sec < 90) return `Try again in ${Math.max(1, sec)} second${sec === 1 ? '' : 's'}.`;
  const min = Math.ceil(sec / 60);
  return `Try again in ${min} minute${min === 1 ? '' : 's'}.`;
}
