import "server-only";
import { getDb } from "./db";

/**
 * Per player spin throttle.
 *
 * The rolling pool is shared and collapses the instant a good card is released,
 * so whoever clicks first after a busy stretch has materially better odds. A
 * script exploits that; a person cannot. This does not make the game fair, it
 * just removes the mechanical advantage of automation.
 */

export const SPIN_WINDOW_SECONDS = 60;
export const SPIN_MAX_PER_WINDOW = Number(process.env.SPIN_MAX_PER_MINUTE ?? 20);
/** Minimum gap between two spins by the same player. */
export const SPIN_MIN_GAP_MS = Number(process.env.SPIN_MIN_GAP_MS ?? 700);

export interface RateVerdict {
  ok: boolean;
  retryAfterMs: number;
  reason?: string;
  spinsInWindow: number;
}

export async function checkSpinRate(userId: string): Promise<RateVerdict> {
  const db = await getDb();

  const { rows: last } = await db.query<{ ms: string }>(
    `SELECT EXTRACT(EPOCH FROM (NOW() - MAX(at))) * 1000 AS ms
       FROM spin_rate WHERE user_id = $1`,
    [userId]
  );
  const sinceLast = last[0]?.ms == null ? Infinity : Number(last[0].ms);
  if (sinceLast < SPIN_MIN_GAP_MS) {
    return {
      ok: false,
      retryAfterMs: Math.ceil(SPIN_MIN_GAP_MS - sinceLast),
      reason: "too_fast",
      spinsInWindow: 0,
    };
  }

  const { rows } = await db.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM spin_rate
      WHERE user_id = $1 AND at > NOW() - ($2 || ' seconds')::interval`,
    [userId, String(SPIN_WINDOW_SECONDS)]
  );
  const n = Number(rows[0]?.n ?? 0);
  if (n >= SPIN_MAX_PER_WINDOW) {
    return {
      ok: false,
      retryAfterMs: SPIN_WINDOW_SECONDS * 1000,
      reason: "rate_limited",
      spinsInWindow: n,
    };
  }
  return { ok: true, retryAfterMs: 0, spinsInWindow: n };
}

export async function recordSpinAttempt(userId: string): Promise<void> {
  const db = await getDb();
  await db.query(`INSERT INTO spin_rate (user_id) VALUES ($1)`, [userId]);
  // Cheap self pruning so the table cannot grow without bound.
  if (Math.random() < 0.02) {
    await db.query(`DELETE FROM spin_rate WHERE at < NOW() - INTERVAL '1 hour'`);
  }
}
