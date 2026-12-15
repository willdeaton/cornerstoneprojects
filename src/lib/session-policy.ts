/*
 * Session idle policy, shared by the browser (the countdown and the warning
 * dialog) and the server (the check that actually ends the session).
 *
 * No `server-only` here on purpose: these are plain numbers the client needs
 * too, and the one place they live is what keeps the two sides agreeing.
 */

/** A session ends after this long without any user activity. */
export const IDLE_TIMEOUT_MS = 20 * 60_000;

/** How long before the end the "are you still here?" dialog shows. */
export const IDLE_WARNING_MS = 60_000;

/**
 * Extra time the server allows past IDLE_TIMEOUT_MS before refusing a session.
 *
 * The browser reports activity in batches, at most once a minute, so the
 * server's view of "last active" can lag real activity by up to that long.
 * Without this slack a user who is plainly still working could be refused on
 * the server a moment before the browser's own timer would have warned them.
 * The browser signs out at IDLE_TIMEOUT_MS exactly; this only decides how
 * long a session that nobody signed out of lives on the server.
 */
export const SERVER_IDLE_GRACE_MS = 2 * 60_000;

/** The browser tells the server about activity at most this often. */
export const ACTIVITY_REPORT_INTERVAL_MS = 60_000;
