import { getDb } from "../db";

/**
 * Release matrix.
 *
 * A card may only be won if the store has taken in enough money recently to
 * absorb it. The pool is global: it does not matter which player funded it or
 * which player wins, only what the store has grossed inside a rolling window.
 *
 * Three independent brakes, all of which must allow a release:
 *
 *   1. LADDER      pooled revenue maps to a maximum card value.
 *   2. MARGIN GUARD payout so far must not push window margin below the floor.
 *   3. COVERAGE     each premium release debits value * multiplier from the
 *                   pool, so the gate closes behind it.
 *
 * A flat percentage was tried first and is wrong at both ends. Ten percent of a
 * $1,000 window is a $100 card, which is far too generous on a thin day. The
 * ladder holds small windows tight and opens up only once volume is real.
 */

export interface MatrixTier {
  minRevenueUsd: number;
  maxCardValueUsd: number;
}

export interface MatrixConfig {
  windowMinutes: number;
  ladder: MatrixTier[];
  bulkBandUsd: number;
  /**
   * Card value above which the ladder is no longer consulted. Below it the
   * hand tuned table governs; above it the ceiling is pool/coverage, which is
   * self correcting because a release debits the same pool the ceiling reads.
   */
  ladderHandoffUsd: number;
  /**
   * Whether coverage, the ladder and the bulk band are measured against market
   * value or against what the shop paid. Cost basis is the truthful one for
   * margin, but falls back to market for any card with no cost recorded.
   */
  valueBasis: "market" | "cost";
  premiumAttemptRate: number;
  coverageMultiplier: number;
  ceilingMode: "debit" | "reset";
  /**
   * The single economic dial. A release debits value * this from the pool, so
   * the ceiling is pool/coverageMultiple and the margin floor is
   * 1 - 1/coverageMultiple. Both follow from this one number; configuring a
   * separate profit multiple only created a second, inert dial.
   */
  jackpotEnabled: boolean;
  jackpotSharePct: number;
  perPlayerCooldownMinutes: number;
}

export interface MatrixState {
  config: MatrixConfig;
  windowStart: string;
  revenueUsd: number;
  debitedUsd: number;
  availableUsd: number;
  /** Ladder rung currently in force. */
  rung: MatrixTier;
  /** Hard cap on card value right now, after every brake is applied. */
  ceilingUsd: number;
  /** Total market value already handed out in this window. */
  payoutUsd: number;
  marginPct: number | null;
  /** Set when the margin guard, not the ladder, is what is holding things back. */
  marginBlocked: boolean;
  jackpot: { enabled: boolean; reserveUsd: number; unlocksCardValueUsd: number } | null;
  nextRung: MatrixTier | null;
}

const num = (v: unknown) => (v == null ? 0 : Number(v));

/**
 * The figure a card is judged by. Falls back to market whenever cost is
 * missing, so a partially costed catalogue never silently values cards at zero.
 */
export function valueOf(
  card: { priceUsd: number; unitCostUsd?: number | null },
  basis: "market" | "cost"
): number {
  if (basis === "cost" && card.unitCostUsd != null && card.unitCostUsd > 0) {
    return card.unitCostUsd;
  }
  return card.priceUsd;
}
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Margin floor implied by the coverage multiple.
 *
 * A release costs value * c from a pool of size R, so at most R/c of value can
 * leave, which is a payout ratio of 1/c and a margin of 1 - 1/c. Coverage of 9
 * is an 88.9% floor. This is derived, never configured: a separately editable
 * floor could only ever agree with this or be silently overridden by it.
 */
export function marginFloorFor(coverageMultiple: number): number {
  const c = Math.max(1, coverageMultiple);
  return (1 - 1 / c) * 100;
}

export function effectiveMarginFloorPct(cfg: MatrixConfig): number {
  return marginFloorFor(cfg.coverageMultiplier);
}

export const DEFAULT_LADDER: MatrixTier[] = [
  { minRevenueUsd: 0, maxCardValueUsd: 5 },
  { minRevenueUsd: 250, maxCardValueUsd: 10 },
  { minRevenueUsd: 500, maxCardValueUsd: 15 },
  { minRevenueUsd: 1000, maxCardValueUsd: 20 },
  { minRevenueUsd: 2500, maxCardValueUsd: 45 },
  { minRevenueUsd: 5000, maxCardValueUsd: 90 },
  { minRevenueUsd: 10000, maxCardValueUsd: 185 },
  { minRevenueUsd: 25000, maxCardValueUsd: 450 },
  { minRevenueUsd: 50000, maxCardValueUsd: 900 },
];

function parseLadder(raw: unknown): MatrixTier[] {
  let arr: unknown = raw;
  if (typeof raw === "string") {
    try {
      arr = JSON.parse(raw);
    } catch {
      return DEFAULT_LADDER;
    }
  }
  if (!Array.isArray(arr) || !arr.length) return DEFAULT_LADDER;
  const tiers = arr
    .map((t) => ({
      minRevenueUsd: Number((t as MatrixTier).minRevenueUsd),
      maxCardValueUsd: Number((t as MatrixTier).maxCardValueUsd),
    }))
    .filter((t) => Number.isFinite(t.minRevenueUsd) && Number.isFinite(t.maxCardValueUsd))
    .sort((a, b) => a.minRevenueUsd - b.minRevenueUsd);
  return tiers.length ? tiers : DEFAULT_LADDER;
}

/**
 * Ceiling from ladder and coverage combined.
 *
 * The two used to be independent gates that could disagree. Now the ladder only
 * governs up to the handoff; past it, coverage alone decides, so the ceiling
 * collapses automatically the moment a release debits the pool.
 */
export function ceilingFrom(
  cfg: MatrixConfig,
  poolUsd: number,
  ladderCeilingUsd: number
): number {
  const coverageCeiling = poolUsd / Math.max(1, cfg.coverageMultiplier);
  if (ladderCeilingUsd >= cfg.ladderHandoffUsd) {
    // Handed off: the table is out of the picture.
    return Math.max(cfg.bulkBandUsd, coverageCeiling);
  }
  return Math.max(cfg.bulkBandUsd, Math.min(ladderCeilingUsd, coverageCeiling));
}

/** Highest rung whose revenue threshold the pool has reached. */
export function rungFor(ladder: MatrixTier[], revenueUsd: number): MatrixTier {
  let hit = ladder[0];
  for (const t of ladder) {
    if (revenueUsd >= t.minRevenueUsd) hit = t;
    else break;
  }
  return hit;
}

export function nextRungAfter(ladder: MatrixTier[], revenueUsd: number): MatrixTier | null {
  return ladder.find((t) => t.minRevenueUsd > revenueUsd) ?? null;
}

export async function getConfig(): Promise<MatrixConfig> {
  const db = await getDb();
  const { rows } = await db.query(`SELECT * FROM matrix_config WHERE id = 1`);
  const r = rows[0] ?? {};
  return {
    windowMinutes: Number(r.window_minutes ?? 60),
    ladder: parseLadder(r.ladder),
    bulkBandUsd: Number(r.bulk_band_usd ?? 2),
    ladderHandoffUsd: Number(r.ladder_handoff_usd ?? 50),
    valueBasis: (r.value_basis ?? "market") as "market" | "cost",
    premiumAttemptRate: Number(r.premium_attempt_rate ?? 0.04),
    coverageMultiplier: Number(r.coverage_multiplier ?? 9),
    ceilingMode: (r.ceiling_mode ?? "debit") as "debit" | "reset",

    jackpotEnabled: Boolean(r.jackpot_enabled ?? false),
    jackpotSharePct: Number(r.jackpot_share_pct ?? 30),
    perPlayerCooldownMinutes: Number(r.per_player_cooldown_m ?? 0),
  };
}

export async function setConfig(patch: Partial<MatrixConfig>): Promise<MatrixConfig> {
  const db = await getDb();
  const map: Partial<Record<keyof MatrixConfig, string>> = {
    windowMinutes: "window_minutes",
    bulkBandUsd: "bulk_band_usd",
    ladderHandoffUsd: "ladder_handoff_usd",
    valueBasis: "value_basis",
    premiumAttemptRate: "premium_attempt_rate",
    coverageMultiplier: "coverage_multiplier",
    ceilingMode: "ceiling_mode",

    jackpotEnabled: "jackpot_enabled",
    jackpotSharePct: "jackpot_share_pct",
    perPlayerCooldownMinutes: "per_player_cooldown_m",
  };
  const sets: string[] = [];
  const vals: unknown[] = [];

  for (const [k, v] of Object.entries(patch)) {
    if (k === "ladder" || v === undefined) continue;
    const col = map[k as keyof MatrixConfig];
    if (!col) continue;
    vals.push(v);
    sets.push(`${col} = $${vals.length}`);
  }
  if (patch.ladder) {
    const clean = parseLadder(patch.ladder);
    vals.push(JSON.stringify(clean));
    sets.push(`ladder = $${vals.length}`);
  }
  if (sets.length) {
    await db.query(
      `UPDATE matrix_config SET ${sets.join(", ")}, updated_at = NOW() WHERE id = 1`,
      vals
    );
  }
  return getConfig();
}

export async function recordRevenue(params: {
  amountUsd: number;
  userId?: string;
  reference?: string;
  kind?: string;
}): Promise<void> {
  if (!(params.amountUsd > 0)) return;
  const db = await getDb();
  await db.query(
    `INSERT INTO revenue_events (kind, amount_usd, user_id, reference) VALUES ($1,$2,$3,$4)`,
    [
      params.kind ?? "credit_purchase",
      params.amountUsd,
      params.userId ?? null,
      params.reference ?? null,
    ]
  );
}

export async function getState(cfg?: MatrixConfig): Promise<MatrixState> {
  const config = cfg ?? (await getConfig());
  const db = await getDb();
  const win = `${config.windowMinutes} minutes`;

  const [{ rows: rev }, { rows: deb }, { rows: pay }, { rows: jack }] = await Promise.all([
    db.query(
      `SELECT COALESCE(SUM(amount_usd),0) AS s FROM revenue_events WHERE at > NOW() - $1::interval`,
      [win]
    ),
    db.query(
      `SELECT COALESCE(SUM(debit_usd),0) AS s FROM coverage_debits WHERE at > NOW() - $1::interval`,
      [win]
    ),
    db.query(
      `SELECT COALESCE(SUM(card_value),0) AS s FROM coverage_debits WHERE at > NOW() - $1::interval`,
      [win]
    ),
    db.query(
      `SELECT COALESCE(SUM(card_value),0) AS s FROM jackpot_releases WHERE at > NOW() - $1::interval`,
      [win]
    ),
  ]);

  const revenueUsd = num(rev[0]?.s);
  const debitedUsd = num(deb[0]?.s);
  const payoutUsd = num(pay[0]?.s) + num(jack[0]?.s);
  const availableUsd = Math.max(0, revenueUsd - debitedUsd);

  // Routine premiums cannot spend the jackpot reserve.
  const reserveUsd = config.jackpotEnabled
    ? round2((revenueUsd * config.jackpotSharePct) / 100)
    : 0;
  const spendableUsd = Math.max(0, availableUsd - reserveUsd);

  const rung = rungFor(config.ladder, revenueUsd);
  let ceilingUsd = ceilingFrom(config, spendableUsd, rung.maxCardValueUsd);

  // Margin brake. Payout may not push window margin below the floor.
  const marginPct = revenueUsd > 0 ? ((revenueUsd - payoutUsd) / revenueUsd) * 100 : null;
  const floorPct = effectiveMarginFloorPct(config);
  const maxTotalPayout = revenueUsd * (1 - floorPct / 100);
  const payoutHeadroom = Math.max(0, maxTotalPayout - payoutUsd);
  const marginBlocked = revenueUsd > 0 && payoutHeadroom < ceilingUsd;
  if (revenueUsd > 0) {
    ceilingUsd = Math.min(ceilingUsd, Math.max(config.bulkBandUsd, payoutHeadroom));
  }

  ceilingUsd = Math.floor(ceilingUsd * 100) / 100;

  return {
    config,
    windowStart: new Date(Date.now() - config.windowMinutes * 60_000).toISOString(),
    revenueUsd: round2(revenueUsd),
    debitedUsd: round2(debitedUsd),
    availableUsd: round2(availableUsd),
    rung,
    ceilingUsd,
    payoutUsd: round2(payoutUsd),
    marginPct: marginPct == null ? null : round2(marginPct),
    marginBlocked,
    jackpot: config.jackpotEnabled
      ? {
          enabled: true,
          reserveUsd,
          unlocksCardValueUsd: round2(reserveUsd / Math.max(1, config.coverageMultiplier)),
        }
      : null,
    nextRung: nextRungAfter(config.ladder, revenueUsd),
  };
}

/**
 * What this spin may draw. Most spins are deliberately held to bulk: the
 * attempt rate is what makes a rare feel like an event rather than a payout
 * schedule.
 */
export async function drawBand(params: {
  userId?: string;
  state?: MatrixState;
}): Promise<{
  maxValueUsd: number;
  premiumAllowed: boolean;
  jackpotAttempt: boolean;
  reason: string;
  state: MatrixState;
}> {
  const state = params.state ?? (await getState());
  const { config } = state;
  const bulk = {
    maxValueUsd: config.bulkBandUsd,
    premiumAllowed: false,
    jackpotAttempt: false,
    state,
  };

  if (state.marginBlocked && state.ceilingUsd <= config.bulkBandUsd) {
    return { ...bulk, reason: "margin floor reached" };
  }
  if (state.ceilingUsd <= config.bulkBandUsd) {
    return { ...bulk, reason: "revenue below premium rung" };
  }

  if (config.perPlayerCooldownMinutes > 0 && params.userId) {
    const db = await getDb();
    const { rows } = await db.query(
      `SELECT 1 FROM coverage_debits WHERE user_id = $1 AND at > NOW() - $2::interval LIMIT 1`,
      [params.userId, `${config.perPlayerCooldownMinutes} minutes`]
    );
    if (rows.length) return { ...bulk, reason: "player rare cooldown" };
  }

  // Jackpot fires rarely and only when the reserve alone can cover a card that
  // beats the routine ceiling. This is what produces the headline moment.
  if (state.jackpot && state.jackpot.unlocksCardValueUsd > state.ceilingUsd) {
    const odds = Math.max(0.002, config.premiumAttemptRate / 20);
    if (Math.random() < odds) {
      return {
        maxValueUsd: state.jackpot.unlocksCardValueUsd,
        premiumAllowed: true,
        jackpotAttempt: true,
        reason: "jackpot reserve released",
        state,
      };
    }
  }

  if (Math.random() > config.premiumAttemptRate) {
    return { ...bulk, reason: "premium attempt not rolled" };
  }

  return {
    maxValueUsd: state.ceilingUsd,
    premiumAllowed: true,
    jackpotAttempt: false,
    reason: "premium unlocked",
    state,
  };
}

/**
 * Atomically reserve coverage for a card BEFORE it is claimed.
 *
 * The previous ordering read the budget in drawBand(), claimed the card, and
 * only then debited. Concurrent spins could all pass the same budget check and
 * each release a premium, overspending the pool by a multiple of the intended
 * cap. Shopify's inventory CAS protects stock, not money.
 *
 * This runs the whole check-and-write inside one transaction, serialised on the
 * matrix_config row, so exactly one spin can win any given slice of budget.
 * Call releaseCoverage() if the subsequent inventory claim then fails.
 */
export async function reserveCoverage(params: {
  spinId: string;
  cardId: string;
  cardValueUsd: number;
  userId?: string;
  jackpot?: boolean;
  config?: MatrixConfig;
}): Promise<{ ok: boolean; debitId: number | null; debited: number; reason: string }> {
  const config = params.config ?? (await getConfig());

  // Bulk is what the game exists to move. It never touches the pool.
  if (params.cardValueUsd <= config.bulkBandUsd) {
    return { ok: true, debitId: null, debited: 0, reason: "bulk, no coverage needed" };
  }

  const db = await getDb();
  const win = `${config.windowMinutes} minutes`;

  return db.withTx(async (tx) => {
    // Serialisation point. Every coverage decision queues behind this row.
    await tx.query(`SELECT 1 FROM matrix_config WHERE id = 1 FOR UPDATE`);

    const { rows: r1 } = await tx.query(
      `SELECT COALESCE(SUM(amount_usd),0) AS s FROM revenue_events WHERE at > NOW() - $1::interval`,
      [win]
    );
    const { rows: r2 } = await tx.query(
      `SELECT COALESCE(SUM(debit_usd),0) AS d, COALESCE(SUM(card_value),0) AS v
         FROM coverage_debits WHERE at > NOW() - $1::interval`,
      [win]
    );
    const { rows: r3 } = await tx.query(
      `SELECT COALESCE(SUM(card_value),0) AS v FROM jackpot_releases WHERE at > NOW() - $1::interval`,
      [win]
    );

    const revenueUsd = num(r1[0]?.s);
    const debitedUsd = num(r2[0]?.d);
    const payoutUsd = num(r2[0]?.v) + num(r3[0]?.v);
    const availableUsd = Math.max(0, revenueUsd - debitedUsd);

    const reserveUsd = config.jackpotEnabled
      ? (revenueUsd * config.jackpotSharePct) / 100
      : 0;
    const spendableUsd = params.jackpot
      ? availableUsd
      : Math.max(0, availableUsd - reserveUsd);

    // Brake 1: ladder, but only below the handoff. Above it coverage governs
    // on its own, which brake 3 already enforces.
    const rung = rungFor(config.ladder, revenueUsd);
    const ceiling = ceilingFrom(config, spendableUsd, rung.maxCardValueUsd);
    if (!params.jackpot && params.cardValueUsd > ceiling) {
      return {
        ok: false,
        debitId: null,
        debited: 0,
        reason:
          rung.maxCardValueUsd >= config.ladderHandoffUsd
            ? `above the coverage ceiling ($${round2(ceiling)})`
            : `above ladder rung ($${rung.maxCardValueUsd})`,
      };
    }

    // Brake 2: profit multiple, expressed as a margin floor.
    const floorPct = effectiveMarginFloorPct(config);
    const maxTotalPayout = revenueUsd * (1 - floorPct / 100);
    if (payoutUsd + params.cardValueUsd > maxTotalPayout) {
      return {
        ok: false,
        debitId: null,
        debited: 0,
        reason: `would breach the ${floorPct.toFixed(1)}% margin floor implied by ${config.coverageMultiplier}x coverage`,
      };
    }


    // Brake 3: coverage.
    const debit = params.jackpot
      ? Math.max(reserveUsd, params.cardValueUsd * config.coverageMultiplier)
      : params.cardValueUsd * config.coverageMultiplier;
    if (debit > spendableUsd) {
      return {
        ok: false,
        debitId: null,
        debited: 0,
        reason: `coverage short: needs $${round2(debit)}, pool has $${round2(spendableUsd)}`,
      };
    }

    const { rows } = await tx.query(
      `INSERT INTO coverage_debits (spin_id, card_id, card_value, debit_usd, multiplier, user_id)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [
        params.spinId,
        params.cardId,
        params.jackpot ? 0 : params.cardValueUsd,
        debit,
        config.coverageMultiplier,
        params.userId ?? null,
      ]
    );
    if (params.jackpot) {
      await tx.query(
        `INSERT INTO jackpot_releases (spin_id, card_id, card_value, reserve_at_release, user_id)
         VALUES ($1,$2,$3,$4,$5)`,
        [params.spinId, params.cardId, params.cardValueUsd, reserveUsd, params.userId ?? null]
      );
    }
    return {
      ok: true,
      debitId: Number(rows[0]?.id ?? 0),
      debited: round2(debit),
      reason: "reserved",
    };
  });
}

/** Hand budget back when the inventory claim failed after we reserved. */
export async function releaseCoverage(debitId: number | null, spinId?: string): Promise<void> {
  if (!debitId) return;
  const db = await getDb();
  await db.query(`DELETE FROM coverage_debits WHERE id = $1`, [debitId]);
  if (spinId) await db.query(`DELETE FROM jackpot_releases WHERE spin_id = $1`, [spinId]);
}

/** Consume coverage for a card that just went out. Bulk never debits. */
export async function debitForRelease(params: {
  spinId: string;
  cardId: string;
  cardValueUsd: number;
  userId?: string;
  jackpot?: boolean;
  config?: MatrixConfig;
}): Promise<number> {
  const config = params.config ?? (await getConfig());
  if (params.cardValueUsd <= config.bulkBandUsd) return 0;
  const db = await getDb();

  if (params.jackpot) {
    const state = await getState(config);
    await db.query(
      `INSERT INTO jackpot_releases (spin_id, card_id, card_value, reserve_at_release, user_id)
       VALUES ($1,$2,$3,$4,$5)`,
      [
        params.spinId,
        params.cardId,
        params.cardValueUsd,
        state.jackpot?.reserveUsd ?? 0,
        params.userId ?? null,
      ]
    );
    // A jackpot consumes its whole reserve, so the next one has to be re-earned.
    const debit = (state.jackpot?.reserveUsd ?? 0) || params.cardValueUsd * config.coverageMultiplier;
    await db.query(
      `INSERT INTO coverage_debits (spin_id, card_id, card_value, debit_usd, multiplier, user_id)
       VALUES ($1,$2,0,$3,$4,$5)`,
      [params.spinId, params.cardId, debit, config.coverageMultiplier, params.userId ?? null]
    );
    return round2(debit);
  }

  if (config.ceilingMode === "reset") {
    const state = await getState(config);
    const debit = state.availableUsd;
    await db.query(
      `INSERT INTO coverage_debits (spin_id, card_id, card_value, debit_usd, multiplier, user_id)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        params.spinId,
        params.cardId,
        params.cardValueUsd,
        debit,
        config.coverageMultiplier,
        params.userId ?? null,
      ]
    );
    return round2(debit);
  }

  const debit = params.cardValueUsd * config.coverageMultiplier;
  await db.query(
    `INSERT INTO coverage_debits (spin_id, card_id, card_value, debit_usd, multiplier, user_id)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [
      params.spinId,
      params.cardId,
      params.cardValueUsd,
      debit,
      config.coverageMultiplier,
      params.userId ?? null,
    ]
  );
  return round2(debit);
}

export async function profitReport(hours = 24) {
  const db = await getDb();
  const iv = `${hours} hours`;
  const [{ rows: rev }, { rows: out }, { rows: jack }, { rows: sp }] = await Promise.all([
    db.query(
      `SELECT COALESCE(SUM(amount_usd),0) AS revenue, COUNT(*)::int AS purchases
         FROM revenue_events WHERE at > NOW() - $1::interval`,
      [iv]
    ),
    db.query(
      `SELECT COALESCE(SUM(card_value),0) AS card_cost, COUNT(*)::int AS n
         FROM coverage_debits WHERE at > NOW() - $1::interval`,
      [iv]
    ),
    db.query(
      `SELECT COALESCE(SUM(card_value),0) AS card_cost, COUNT(*)::int AS n
         FROM jackpot_releases WHERE at > NOW() - $1::interval`,
      [iv]
    ),
    db.query(
      `SELECT COUNT(*)::int AS n FROM spins
        WHERE status IN ('claimed','committed') AND created_at > NOW() - $1::interval`,
      [iv]
    ),
  ]);

  const revenue = num(rev[0]?.revenue);
  const premiumCost = num(out[0]?.card_cost) + num(jack[0]?.card_cost);
  return {
    windowHours: hours,
    revenueUsd: round2(revenue),
    creditPurchases: Number(rev[0]?.purchases ?? 0),
    spins: Number(sp[0]?.n ?? 0),
    premiumReleases: Number(out[0]?.n ?? 0),
    jackpotReleases: Number(jack[0]?.n ?? 0),
    premiumCardValueUsd: round2(premiumCost),
    grossMarginUsd: round2(revenue - premiumCost),
    grossMarginPct: revenue > 0 ? round2(((revenue - premiumCost) / revenue) * 100) : null,
  };
}
