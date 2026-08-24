import { randomUUID } from "node:crypto";
import { getDb } from "../db";
import { getProvider } from "../shopify";
import type { InventoryCard, Tier } from "../shopify/types";
import { machineById } from "../machines";
import { TIER_ORDER } from "../tiers";
import { oddsFor } from "../machines.server";
import { applyBlacklist, blockReason, loadBlacklist } from "../blacklist";
import {
  affordableChase,
  debitFund,
  ensureAutoTarget,
  markClaimed,
  reservedCardIds,
  type ChasePick,
} from "../chase";
import {
  drawBand,
  getConfig,
  releaseCoverage,
  reserveCoverage,
  valueOf,
} from "../matrix/engine";
import { checkSpinRate, recordSpinAttempt } from "../ratelimit";

/** How long a claimed card is held before the reaper puts it back. */
const RESERVATION_TTL_MS = Number(process.env.RESERVATION_TTL_MS ?? 5 * 60_000);
/** Per-request work budget. Exceeding it returns `retry`, keeping the spinner up. */
const CLAIM_BUDGET_MS = Number(process.env.CLAIM_BUDGET_MS ?? 6_000);
const MAX_ATTEMPTS_PER_REQUEST = Number(process.env.CLAIM_MAX_ATTEMPTS ?? 12);

export type SpinStatus =
  | "claiming"
  | "claimed"
  | "committed"
  | "abandoned"
  | "exhausted";

export interface SpinRecord {
  id: string;
  status: SpinStatus;
  machineId: string;
  userId: string;
  attempts: number;
  card: InventoryCard | null;
  shopifyOrderId: string | null;
  expiresAt: string | null;
}

function rowToSpin(r: any): SpinRecord {
  return {
    id: r.id,
    status: r.status,
    machineId: r.machine_id,
    userId: r.user_id,
    attempts: Number(r.attempts ?? 0),
    card: r.card_json ? (JSON.parse(r.card_json) as InventoryCard) : null,
    shopifyOrderId: r.shopify_order_id ?? null,
    expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
  };
}

/** Weighted tier pick, falling back so a spin always yields a card if any exist. */
function pickCandidate(
  pool: InventoryCard[],
  machineId: string,
  exclude: Set<string>,
  /** Hard cap from the release matrix. Nothing above this may be drawn. */
  maxValueUsd = Infinity,
  /** How a card's value is judged: market price or what the shop paid. */
  valueFor: (c: InventoryCard) => number = (c) => c.priceUsd
): InventoryCard | null {
  const machine = machineById(machineId);
  let usable = pool.filter(
    (c) => c.quantity > 0 && !exclude.has(c.id) && valueFor(c) <= maxValueUsd
  );
  // Never leave a player empty handed: fall back to the cheapest thing in stock.
  if (!usable.length) {
    const anything = pool
      .filter((c) => c.quantity > 0 && !exclude.has(c.id))
      .sort((a, b) => valueFor(a) - valueFor(b));
    usable = anything.slice(0, 1);
  }
  if (!usable.length) return null;

  const byTier = new Map<Tier, InventoryCard[]>();
  for (const c of usable) {
    const list = byTier.get(c.tier) ?? [];
    list.push(c);
    byTier.set(c.tier, list);
  }

  const odds = oddsFor(machine.id);
  const entries = TIER_ORDER.map(
    (t: Tier) => [t, odds[t] ?? 0, byTier.get(t) ?? []] as const
  ).filter(([, w, list]) => w > 0 && list.length > 0);

  if (!entries.length) {
    // No tier the machine offers is in stock. Still guarantee a card.
    return usable[Math.floor(Math.random() * usable.length)];
  }

  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [, w, list] of entries) {
    if (r < w) return list[Math.floor(Math.random() * list.length)];
    r -= w;
  }
  const last = entries[entries.length - 1][2];
  return last[Math.floor(Math.random() * last.length)];
}

async function logAttempt(spinId: string, cardId: string, outcome: string, detail?: string) {
  const db = await getDb();
  await db.query(
    `INSERT INTO claim_attempts (spin_id, card_id, outcome, detail) VALUES ($1,$2,$3,$4)`,
    [spinId, cardId, outcome, detail ?? null]
  );
}

/** Cards a webhook told us were sold on the storefront very recently. */
async function recentExternalSales(): Promise<Set<string>> {
  const db = await getDb();
  const { rows } = await db.query<{ card_id: string }>(
    `SELECT card_id FROM external_sales WHERE seen_at > NOW() - INTERVAL '2 minutes'`
  );
  return new Set(rows.map((r) => r.card_id));
}

/**
 * Create (or resume) a spin. Idempotent on `idempotencyKey` so a retried
 * request can never claim two cards.
 */
export async function startSpin(params: {
  userId: string;
  machineId: string;
  idempotencyKey: string;
}): Promise<SpinRecord> {
  const db = await getDb();
  const { rows: existing } = await db.query(
    `SELECT * FROM spins WHERE idempotency_key = $1`,
    [params.idempotencyKey]
  );
  if (existing.length) return rowToSpin(existing[0]);

  const id = randomUUID();
  await db.query(
    `INSERT INTO spins (id, idempotency_key, user_id, machine_id, status)
     VALUES ($1,$2,$3,$4,'claiming')`,
    [id, params.idempotencyKey, params.userId, params.machineId]
  );
  return {
    id,
    status: "claiming",
    machineId: params.machineId,
    userId: params.userId,
    attempts: 0,
    card: null,
    shopifyOrderId: null,
    expiresAt: null,
  };
}

/**
 * Try to atomically claim a card for this spin.
 *
 * Every lost compare-and-swap means a storefront buyer took that card between
 * our read and our write. We record it, drop that card, and roll again. The
 * caller keeps the spin animation running until this resolves.
 */
export async function attemptClaim(spinId: string): Promise<SpinRecord> {
  const db = await getDb();
  const { rows } = await db.query(`SELECT * FROM spins WHERE id = $1`, [spinId]);
  if (!rows.length) throw new Error(`unknown spin ${spinId}`);
  let spin = rowToSpin(rows[0]);
  if (spin.status !== "claiming") return spin;

  const provider = getProvider();
  const started = Date.now();
  const exclude = await recentExternalSales();
  let attempts = spin.attempts;

  // Ask the matrix what this spin is allowed to draw before touching stock.
  const matrixCfg = await getConfig();
  const basisValue = (c: InventoryCard) => valueOf(c, matrixCfg.valueBasis);
  const band = await drawBand({ userId: spin.userId });
  const cap = band.maxValueUsd;

  // Held-back stock (convention tables, physical storefront) never enters the
  // pool, and chase cards are set aside so they cannot fall out by accident.
  const blacklist = await loadBlacklist();
  const reserved = await reservedCardIds();

  /**
   * Hold back exactly ONE copy of a featured card, not the whole SKU.
   *
   * Selection weights by stock depth, so the featured card is usually one the
   * shop has several of. Parking every copy for however long the chase stands
   * takes real inventory out of circulation for no benefit: the chase only
   * needs a single copy set aside.
   */
  const holdOneCopy = (cards: InventoryCard[]) =>
    cards
      .map((c) =>
        reserved.has(c.id) ? { ...c, quantity: c.quantity - 1 } : c
      )
      .filter((c) => c.quantity > 0);
  let pool = holdOneCopy(applyBlacklist(await provider.listAvailable(), blacklist));

  /**
   * The featured card is the prize when the pool can fund it. Checked before
   * the ordinary roll so a premium-eligible spin reaches for the chase first.
   */
  // Auto churn needs the blacklist applied but not the reserved filter: the
  // reserved set is the manual chase itself, which is exactly what may drop.
  let chasePick: ChasePick | null = null;
  {
    const all = applyBlacklist(await provider.listAvailable(), blacklist);
    // Keep a target on the board even in a lull: the card is the revenue goal.
    await ensureAutoTarget(
      spin.machineId,
      all,
      band.state.revenueUsd,
      matrixCfg.bulkBandUsd
    );
    chasePick = await affordableChase(
      spin.machineId,
      all,
      band.state.revenueUsd,
      matrixCfg.bulkBandUsd
    );
  }

  while (Date.now() - started < CLAIM_BUDGET_MS && attempts < spin.attempts + MAX_ATTEMPTS_PER_REQUEST) {
    // Chase card first when it is affordable and has not already been tried.
    const candidate =
      chasePick && !exclude.has(chasePick.card.id)
        ? chasePick.card
        : pickCandidate(pool, spin.machineId, exclude, cap, basisValue);
    if (!candidate) {
      // refresh once before giving up
      pool = holdOneCopy(applyBlacklist(await provider.listAvailable(), blacklist));
      const retryCandidate = pickCandidate(pool, spin.machineId, exclude, cap, basisValue);
      if (!retryCandidate) {
        await db.query(`UPDATE spins SET status='exhausted', attempts=$2 WHERE id=$1`, [
          spinId,
          attempts,
        ]);
        return { ...spin, status: "exhausted", attempts };
      }
      continue;
    }

    attempts++;

    // Second gate, immediately before we commit anything. The pool was already
    // filtered, but a card blacklisted mid-spin must still never go out.
    const blocked = blockReason(candidate, blacklist);
    if (blocked) {
      await logAttempt(spinId, candidate.id, "blacklisted", blocked);
      exclude.add(candidate.id);
      continue;
    }

    // The chase card is paid for out of its own escrow jar, which has already
    // been checked. Running it through the rolling pool as well would gate it
    // twice and defeat the point of a separate accumulator.
    const isChase = Boolean(chasePick && candidate.id === chasePick.card.id);

    // Reserve the money BEFORE taking the stock. Doing it the other way round
    // lets concurrent spins each pass the same budget check and overspend.
    const reservation = isChase
      ? { ok: true as const, debitId: null, debited: 0, reason: "chase jar" }
      : await reserveCoverage({
          spinId,
          cardId: candidate.id,
          cardValueUsd: basisValue(candidate),
          userId: spin.userId,
          jackpot: band.jackpotAttempt,
          config: matrixCfg,
        });
    if (!reservation.ok) {
      await logAttempt(spinId, candidate.id, "matrix_blocked", reservation.reason);
      exclude.add(candidate.id);
      continue;
    }

    const outcome = await provider.claimOne(candidate.id, candidate.quantity);

    if (outcome.ok) {
      const held = outcome.remaining;
      const card = outcome.card;
      await db.query(
        `UPDATE spins
            SET status='claimed', card_id=$2, card_json=$3, attempts=$4,
                held_quantity=$5, claimed_at=NOW(),
                expires_at = NOW() + ($6 || ' milliseconds')::interval
          WHERE id=$1`,
        [spinId, card.id, JSON.stringify(card), attempts, held, String(RESERVATION_TTL_MS)]
      );
      await logAttempt(
        spinId,
        card.id,
        "won",
        `remaining=${held} cap=${cap === Infinity ? "none" : cap} (${band.reason})`
      );
      if (chasePick && card.id === chasePick.card.id) {
        if (chasePick.mode === "manual") {
          // Ends the scheduled run and spends the jar.
          await markClaimed({ spinId, machineId: spin.machineId, userId: spin.userId });
        } else {
          // Auto churn: spend the jar and keep going, no run to end.
          await debitFund(spin.machineId, chasePick.costUsd);
        }
        await logAttempt(
          spinId,
          card.id,
          chasePick.mode === "manual" ? "chase_claimed" : "auto_chase",
          `$${card.priceUsd.toFixed(2)} cost $${chasePick.costUsd.toFixed(2)}`
        );
      }
      if (reservation.debited > 0) {
        await logAttempt(
          spinId,
          card.id,
          band.jackpotAttempt ? "jackpot_release" : "coverage_debit",
          `-$${reservation.debited.toFixed(2)}`
        );
      }
      if (held <= 0) await provider.markSoldOut(card.id).catch(() => {});
      const { rows: fresh } = await db.query(`SELECT * FROM spins WHERE id=$1`, [spinId]);
      return rowToSpin(fresh[0]);
    }

    // Lost the stock race after reserving budget: hand the money back.
    await releaseCoverage(reservation.debitId, spinId);

    // Log it, take that card out of contention, roll again.
    await logAttempt(
      spinId,
      candidate.id,
      outcome.reason,
      outcome.reason === "stale" ? `actual=${outcome.actualQuantity}` : (outcome as any).detail
    );
    exclude.add(candidate.id);
    const idx = pool.findIndex((c) => c.id === candidate.id);
    if (idx >= 0) {
      if (outcome.reason === "stale" && outcome.actualQuantity != null) {
        pool[idx] = { ...pool[idx], quantity: outcome.actualQuantity };
      } else {
        pool.splice(idx, 1);
      }
    }
  }

  // Budget spent without a claim. Caller re-invokes; the spinner keeps looping.
  await db.query(`UPDATE spins SET attempts=$2 WHERE id=$1`, [spinId, attempts]);
  return { ...spin, attempts };
}

/** Turn a held reservation into a real order. */
export async function commitSpin(
  spinId: string,
  customer: { email: string; name?: string; id?: string },
  creditsSpent = 1
): Promise<SpinRecord> {
  const db = await getDb();
  const { rows } = await db.query(`SELECT * FROM spins WHERE id=$1`, [spinId]);
  if (!rows.length) throw new Error(`unknown spin ${spinId}`);
  const spin = rowToSpin(rows[0]);
  if (spin.status === "committed") return spin;
  if (spin.status !== "claimed" || !spin.card) {
    throw new Error(`spin ${spinId} is ${spin.status}, cannot commit`);
  }

  const provider = getProvider();
  const order = await provider.createOrder({
    spinId,
    card: spin.card,
    customer,
    creditsSpent,
  });

  await db.query(
    `UPDATE spins SET status='committed', shopify_order_id=$2, committed_at=NOW(), expires_at=NULL
      WHERE id=$1`,
    [spinId, order.orderId]
  );
  return { ...spin, status: "committed", shopifyOrderId: order.orderId, expiresAt: null };
}

/** Put a held card back on the shelf. */
export async function abandonSpin(spinId: string): Promise<SpinRecord> {
  const db = await getDb();
  const { rows } = await db.query(`SELECT * FROM spins WHERE id=$1`, [spinId]);
  if (!rows.length) throw new Error(`unknown spin ${spinId}`);
  const spin = rowToSpin(rows[0]);
  if (spin.status === "committed") return spin;

  if (spin.status === "claimed" && spin.card) {
    const provider = getProvider();
    let expected = Number(rows[0].held_quantity ?? 0);
    let released = false;
    let detail = "";

    // Putting a unit BACK is additive, so a moved quantity is not a conflict.
    // Re-read and retry rather than stranding stock at zero.
    for (let i = 0; i < 4 && !released; i++) {
      const res = await provider.release(spin.card.id, expected);
      if (res.ok) {
        released = true;
        detail = `restored to ${res.remaining}`;
        break;
      }
      if (res.reason === "stale" && res.actualQuantity != null) {
        expected = res.actualQuantity;
        continue;
      }
      const fresh = await provider.getCard(spin.card.id);
      if (!fresh) {
        detail = "card no longer exists";
        break;
      }
      expected = fresh.quantity;
      detail = res.reason;
    }
    await logAttempt(
      spinId,
      spin.card.id,
      released ? "released" : "release_failed",
      detail
    );
  }
  await db.query(`UPDATE spins SET status='abandoned', expires_at=NULL WHERE id=$1`, [spinId]);
  return { ...spin, status: "abandoned" };
}

/** Release reservations that were never committed. Safe to call repeatedly. */
export async function reapExpired(): Promise<number> {
  const db = await getDb();
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM spins
      WHERE status IN ('claiming','claimed') AND expires_at IS NOT NULL AND expires_at < NOW()`
  );
  for (const r of rows) await abandonSpin(r.id).catch(() => {});
  return rows.length;
}

export async function getSpin(spinId: string): Promise<SpinRecord | null> {
  const db = await getDb();
  const { rows } = await db.query(`SELECT * FROM spins WHERE id=$1`, [spinId]);
  return rows.length ? rowToSpin(rows[0]) : null;
}
