import "server-only";
import { getDb } from "./db";
import type { InventoryCard } from "./shopify/types";
import { bandOf, parseWeights, type RarityBand } from "./rarity";

/**
 * Chase card.
 *
 * One featured card per machine, chosen by hand. It is removed from ordinary
 * pulls and only becomes winnable once the release matrix can fund a card of
 * its value, which is why the unlock thresholds are never sent to the browser.
 */

export type ChasePeriod = "day" | "week" | "month";

export interface ChaseCard {
  machineId: string;
  /** Fund must hold cardValue * this before release. Default 2: enough to
   *  rebuy the card twice over at full market. */
  coverageMultiple: number;
  /** Share of each spin carved into this card's jar. */
  fundSharePct: number;
  /** Progress bar is opt in. Off by default. */
  showProgress: boolean;
  fundUsd: number;
  seedUsd: number;
  /** With no manual card scheduled, pick the best affordable card from stock. */
  autoEnabled: boolean;
  /** Cap on what auto churn may feature, as a share of rolling revenue. */
  autoCeilingPct: number;
  /** True when the featured card was chosen by auto churn, not by hand. */
  autoSelected: boolean;
  /** Pull the featured pick toward the top of the band. 0 ignores value. */
  autoValueBias: number;
  /** Selection ceiling never falls below this revenue figure. */
  minRevenueGoalUsd: number;
  rarityWeights: Record<RarityBand, number>;
  /** Share of the period that must elapse before a manual chase can drop. */
  minAgePct: number;
  enabled: boolean;
  cardId: string | null;
  cardName: string | null;
  cardImage: string | null;
  cardValue: number | null;
  cardSet: string | null;
  period: ChasePeriod;
  startsAt: string;
  endsAt: string | null;
  claimedAt: string | null;
  claimedBy: string | null;
}

/** What a player is allowed to see. No thresholds, no progress, no odds. */
export interface PublicChase {
  active: boolean;
  /** Only present when the merchant opted into showing progress. */
  progressPct: number | null;
  name: string | null;
  image: string | null;
  set: string | null;
  valueUsd: number | null;
  period: ChasePeriod;
  endsAt: string | null;
  claimed: boolean;
}

const PERIOD_MS: Record<ChasePeriod, number> = {
  day: 24 * 60 * 60_000,
  week: 7 * 24 * 60 * 60_000,
  month: 30 * 24 * 60 * 60_000,
};

function rowToChase(r: any): ChaseCard {
  return {
    machineId: r.machine_id,
    coverageMultiple: Number(r.coverage_multiple ?? 2),
    fundSharePct: Number(r.fund_share_pct ?? 10),
    showProgress: Boolean(r.show_progress ?? false),
    fundUsd: Number(r.fund_usd ?? 0),
    seedUsd: Number(r.seed_usd ?? 0),
    autoEnabled: r.auto_enabled == null ? true : Boolean(r.auto_enabled),
    autoCeilingPct: Number(r.auto_ceiling_pct ?? 50),
    autoSelected: Boolean(r.auto_selected ?? false),
    autoValueBias: Number(r.auto_value_bias ?? 1.5),
    minRevenueGoalUsd: Number(r.min_revenue_goal_usd ?? 500),
    rarityWeights: parseWeights(r.rarity_weights),
    minAgePct: Number(r.min_age_pct ?? 60),
    enabled: Boolean(r.enabled),
    cardId: r.card_id ?? null,
    cardName: r.card_name ?? null,
    cardImage: r.card_image ?? null,
    cardValue: r.card_value == null ? null : Number(r.card_value),
    cardSet: r.card_set ?? null,
    period: (r.period ?? "week") as ChasePeriod,
    startsAt: new Date(r.starts_at).toISOString(),
    endsAt: r.ends_at ? new Date(r.ends_at).toISOString() : null,
    claimedAt: r.claimed_at ? new Date(r.claimed_at).toISOString() : null,
    claimedBy: r.claimed_by ?? null,
  };
}

export async function getChase(machineId: string): Promise<ChaseCard | null> {
  const db = await getDb();
  const { rows } = await db.query(`SELECT * FROM chase_cards WHERE machine_id = $1`, [
    machineId,
  ]);
  return rows.length ? rowToChase(rows[0]) : null;
}

export async function listChase(): Promise<ChaseCard[]> {
  const db = await getDb();
  const { rows } = await db.query(`SELECT * FROM chase_cards ORDER BY machine_id`);
  return rows.map(rowToChase);
}

export async function setChase(input: {
  machineId: string;
  enabled: boolean;
  period?: ChasePeriod;
  coverageMultiple?: number;
  fundSharePct?: number;
  showProgress?: boolean;
  seedUsd?: number;
  autoEnabled?: boolean;
  minAgePct?: number;
  autoCeilingPct?: number;
  minRevenueGoalUsd?: number;
  autoValueBias?: number;
  rarityWeights?: Partial<Record<RarityBand, number>>;
  card?: {
    id: string;
    name: string;
    image: string;
    value: number;
    set?: string;
  } | null;
}): Promise<ChaseCard> {
  const db = await getDb();
  const period = input.period ?? "week";
  const endsAt = new Date(Date.now() + PERIOD_MS[period]).toISOString();
  const auto = input.autoEnabled ?? true;
  const minAge = input.minAgePct ?? 60;
  const autoCeiling = input.autoCeilingPct ?? 50;
  const minGoal = input.minRevenueGoalUsd ?? 500;
  const valueBias = input.autoValueBias ?? 1.5;
  const weightsJson = JSON.stringify(parseWeights(input.rarityWeights ?? null));

  if (input.card === null) {
    await db.query(
      `INSERT INTO chase_cards
         (machine_id, enabled, period, starts_at, ends_at, auto_enabled, min_age_pct,
          auto_ceiling_pct, rarity_weights, coverage_multiple, fund_share_pct,
          show_progress, seed_usd, min_revenue_goal_usd, auto_value_bias,
          auto_selected, updated_at)
       VALUES ($1,$2,$3,NOW(),$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,FALSE,NOW())
       ON CONFLICT (machine_id) DO UPDATE SET
         enabled = EXCLUDED.enabled, period = EXCLUDED.period,
         auto_enabled = EXCLUDED.auto_enabled, min_age_pct = EXCLUDED.min_age_pct,
         auto_ceiling_pct = EXCLUDED.auto_ceiling_pct,
         rarity_weights = EXCLUDED.rarity_weights,
         coverage_multiple = EXCLUDED.coverage_multiple,
         fund_share_pct = EXCLUDED.fund_share_pct,
         show_progress = EXCLUDED.show_progress,
         seed_usd = EXCLUDED.seed_usd,
         min_revenue_goal_usd = EXCLUDED.min_revenue_goal_usd,
         auto_value_bias = EXCLUDED.auto_value_bias,
         auto_selected = FALSE,
         card_id = NULL, card_name = NULL, card_image = NULL, card_value = NULL,
         card_set = NULL, claimed_at = NULL, claimed_by = NULL, claimed_spin = NULL,
         starts_at = NOW(), ends_at = EXCLUDED.ends_at, updated_at = NOW()`,
      [
        input.machineId,
        input.enabled,
        period,
        endsAt,
        auto,
        minAge,
        autoCeiling,
        weightsJson,
        input.coverageMultiple ?? 2,
        input.fundSharePct ?? 10,
        input.showProgress ?? false,
        input.seedUsd ?? 0,
        minGoal,
        valueBias,
      ]
    );
    return (await getChase(input.machineId))!;
  }

  const c = input.card;
  const cov = input.coverageMultiple ?? 2;
  const share = input.fundSharePct ?? 10;
  const prog = input.showProgress ?? false;
  const seed = input.seedUsd ?? 0;
  // Changing the card resets the jar: a jar filled for one card should not
  // silently pay for a different, pricier one.
  const existing = await getChase(input.machineId);
  const sameCard = existing?.cardId && c?.id && existing.cardId === c.id;
  await db.query(
    `INSERT INTO chase_cards
       (machine_id, enabled, card_id, card_name, card_image, card_value, card_set,
        period, starts_at, ends_at, claimed_at, claimed_by, claimed_spin,
        coverage_multiple, fund_share_pct, show_progress, fund_usd, seed_usd,
        auto_enabled, min_age_pct, auto_ceiling_pct, rarity_weights,
        min_revenue_goal_usd, auto_value_bias, auto_selected, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW(),$9,NULL,NULL,NULL,$10,$11,$12,0,$13,$15,$16,$17,$18,$19,$20,FALSE,NOW())
     ON CONFLICT (machine_id) DO UPDATE SET
       enabled = EXCLUDED.enabled,
       card_id = EXCLUDED.card_id, card_name = EXCLUDED.card_name,
       card_image = EXCLUDED.card_image, card_value = EXCLUDED.card_value,
       card_set = EXCLUDED.card_set, period = EXCLUDED.period,
       starts_at = NOW(), ends_at = EXCLUDED.ends_at,
       claimed_at = NULL, claimed_by = NULL, claimed_spin = NULL,
       coverage_multiple = EXCLUDED.coverage_multiple,
       fund_share_pct = EXCLUDED.fund_share_pct,
       show_progress = EXCLUDED.show_progress,
       fund_usd = CASE WHEN $14 THEN chase_cards.fund_usd ELSE 0 END,
       seed_usd = EXCLUDED.seed_usd,
       auto_enabled = EXCLUDED.auto_enabled,
       min_age_pct = EXCLUDED.min_age_pct,
       auto_ceiling_pct = EXCLUDED.auto_ceiling_pct,
       rarity_weights = EXCLUDED.rarity_weights,
       min_revenue_goal_usd = EXCLUDED.min_revenue_goal_usd,
       auto_value_bias = EXCLUDED.auto_value_bias,
       auto_selected = FALSE,
       updated_at = NOW()`,
    [
      input.machineId,
      input.enabled,
      c?.id ?? null,
      c?.name ?? null,
      c?.image ?? null,
      c?.value ?? null,
      c?.set ?? null,
      period,
      endsAt,
      cov,
      share,
      prog,
      seed,
      Boolean(sameCard),
      auto,
      minAge,
      autoCeiling,
      weightsJson,
      minGoal,
      valueBias,
    ]
  );
  return (await getChase(input.machineId))!;
}

/** Carve a slice of a spin into this machine's jar. Returns what was taken. */
export async function contributeToFund(
  machineId: string,
  spinRevenueUsd: number
): Promise<number> {
  if (!(spinRevenueUsd > 0)) return 0;
  const c = await getChase(machineId);
  if (!isAccruing(c)) return 0;
  const sharePct = c?.fundSharePct ?? 10;
  let take = Math.round(spinRevenueUsd * (sharePct / 100) * 100) / 100;
  if (take <= 0) return 0;

  // Never overfill. Once the jar covers the goal, the slice stays in the
  // rolling pool instead. Carrying the excess forward pre-funded the next chase
  // and made it drop the moment it was chosen.
  const target = c ? fundTarget(c) : 0;
  if (target > 0) {
    const room = Math.max(0, target - ((c?.fundUsd ?? 0) + (c?.seedUsd ?? 0)));
    if (room <= 0) return 0;
    take = Math.min(take, Math.round(room * 100) / 100);
    if (take <= 0) return 0;
  }
  const db = await getDb();
  // Upsert: auto churn runs before a merchant has ever opened the panel.
  await db.query(
    `INSERT INTO chase_cards (machine_id, enabled, fund_usd)
     VALUES ($1, FALSE, $2)
     ON CONFLICT (machine_id) DO UPDATE
       SET fund_usd = chase_cards.fund_usd + EXCLUDED.fund_usd, updated_at = NOW()`,
    [machineId, take]
  );
  return take;
}

/** Spend the jar without ending a scheduled run. Used by auto churn. */
export async function debitFund(machineId: string, amountUsd: number): Promise<void> {
  const db = await getDb();
  await db.query(
    `UPDATE chase_cards
        SET fund_usd = GREATEST(0, fund_usd + seed_usd - $2), seed_usd = 0, updated_at = NOW()
      WHERE machine_id = $1`,
    [machineId, amountUsd]
  );
}

export async function markClaimed(params: {
  machineId: string;
  userId: string;
  spinId: string;
}): Promise<void> {
  const db = await getDb();
  // Releasing spends the jar. It has to refill from scratch, same anti raid
  // logic as the rolling pool but on a longer clock.
  await db.query(
    `UPDATE chase_cards
        SET claimed_at = NOW(), claimed_by = $2, claimed_spin = $3,
            fund_usd = GREATEST(0, fund_usd + seed_usd - (COALESCE(card_value,0) * coverage_multiple)),
            seed_usd = 0,
            updated_at = NOW()
      WHERE machine_id = $1 AND claimed_at IS NULL`,
    [params.machineId, params.userId, params.spinId]
  );
}

/** A manually scheduled card that is still up for grabs. */
export function isLive(c: ChaseCard | null): c is ChaseCard {
  if (!c || !c.enabled || !c.cardId) return false;
  if (c.claimedAt) return false;
  if (c.endsAt && new Date(c.endsAt).getTime() < Date.now()) return false;
  return true;
}

/**
 * The card currently on the board, however it got there.
 *
 * A manual schedule wins. Otherwise auto churn's standing pick is the target.
 * Either way it stays visible while the jar fills: the card is the revenue
 * goal, so hiding it during a lull removes the reason to play.
 */
export function currentTarget(c: ChaseCard | null): ChaseCard | null {
  if (!c || !c.cardId || c.claimedAt) return null;
  if (c.enabled) return isLive(c) ? c : null;
  return c.autoSelected ? c : null;
}

/** Auto churn runs whenever no manual card is scheduled. */
export function isAutoActive(c: ChaseCard | null): boolean {
  if (!c) return true; // no row yet: auto is the default
  if (isLive(c)) return false; // a manual card takes precedence
  return (c as ChaseCard).autoEnabled;
}

/** The jar accrues whenever either mode is running. */
export function isAccruing(c: ChaseCard | null): boolean {
  return isLive(c) || isAutoActive(c);
}

/**
 * Fraction of the scheduled period that has elapsed, 0 to 1.
 * Used to stop a weekly chase being claimed in its first half hour once volume
 * is high enough to fill the jar almost immediately.
 */
export function periodElapsed(c: ChaseCard): number {
  const start = new Date(c.startsAt).getTime();
  const end = c.endsAt ? new Date(c.endsAt).getTime() : start;
  if (end <= start) return 1;
  return Math.min(1, Math.max(0, (Date.now() - start) / (end - start)));
}

/** Target the jar must reach: full market value times the coverage multiple. */
export function fundTarget(c: ChaseCard): number {
  return Math.max(0, (c.cardValue ?? 0) * c.coverageMultiple);
}

export function fundProgressPct(c: ChaseCard): number {
  const target = fundTarget(c);
  if (target <= 0) return 0;
  return Math.min(100, Math.round(((c.fundUsd + c.seedUsd) / target) * 1000) / 10);
}

/** Player-safe projection. Deliberately omits every unlock metric. */
export function toPublic(c: ChaseCard | null): PublicChase {
  const target = currentTarget(c);
  const live = Boolean(target);
  return {
    active: live,
    // Progress is opt in. Off means the player is told nothing about the jar.
    progressPct: live && target!.showProgress ? fundProgressPct(target!) : null,
    name: live ? target!.cardName : null,
    image: live ? target!.cardImage : null,
    set: live ? target!.cardSet : null,
    valueUsd: live ? target!.cardValue : null,
    period: c?.period ?? "week",
    // Auto targets have no deadline: they stand until the jar pays for them.
    endsAt: live && target!.enabled ? target!.endsAt : null,
    claimed: Boolean(c?.claimedAt),
  };
}

/** Featured cards are held out of ordinary pulls across every machine. */
export async function reservedCardIds(): Promise<Set<string>> {
  const all = await listChase();
  return new Set(
    all
      .map(currentTarget)
      .filter((c): c is ChaseCard => Boolean(c?.cardId))
      .map((c) => c.cardId!)
  );
}

/**
 * Make sure auto churn has a target on the board.
 *
 * Selection ceiling is a share of the greater of window revenue and the
 * configured floor, so a cold start or a long lull still features a card worth
 * chasing. The pick then stands until the jar pays for it, rather than being
 * redrawn every spin, which would make the banner flicker and reset the goal.
 */
export async function ensureAutoTarget(
  machineId: string,
  pool: InventoryCard[],
  windowRevenueUsd: number,
  bulkBandUsd: number
): Promise<ChaseCard | null> {
  const c = await getChase(machineId);
  if (isLive(c)) return c; // a manual schedule owns the board
  if (!isAutoActive(c)) return null;

  const cfg = c as ChaseCard | null;
  // Keep the standing pick if it is still real and unclaimed.
  if (cfg?.autoSelected && cfg.cardId && !cfg.claimedAt) {
    const still = pool.find((p) => p.id === cfg.cardId && p.quantity > 0);
    if (still) return cfg;
  }

  const ceilingPct = cfg?.autoCeilingPct ?? 50;
  const floorGoal = cfg?.minRevenueGoalUsd ?? 500;
  const base = Math.max(floorGoal, windowRevenueUsd);
  const ceiling = (base * ceilingPct) / 100;

  const eligible = pool.filter(
    (p) => p.quantity > 0 && p.priceUsd > bulkBandUsd && p.priceUsd <= ceiling
  );
  const card = weightedAutoPick(
    eligible,
    cfg?.rarityWeights ?? parseWeights(null),
    ceiling,
    cfg?.autoValueBias ?? 1.5
  );
  if (!card) return null;

  const db = await getDb();
  await db.query(
    `INSERT INTO chase_cards
       (machine_id, enabled, auto_selected, card_id, card_name, card_image, card_value,
        card_set, starts_at, claimed_at, claimed_by, claimed_spin, updated_at)
     VALUES ($1, FALSE, TRUE, $2,$3,$4,$5,$6, NOW(), NULL, NULL, NULL, NOW())
     ON CONFLICT (machine_id) DO UPDATE SET
       -- Clear the manual flags too. Without this an auto pick made after a
       -- scheduled chase was claimed inherits enabled, its old deadline and its
       -- age gate, and gets treated as a manual run it never was.
       enabled = FALSE, ends_at = NULL,
       auto_selected = TRUE, card_id = EXCLUDED.card_id, card_name = EXCLUDED.card_name,
       card_image = EXCLUDED.card_image, card_value = EXCLUDED.card_value,
       card_set = EXCLUDED.card_set, starts_at = NOW(),
       claimed_at = NULL, claimed_by = NULL, claimed_spin = NULL, updated_at = NOW()`,
    [machineId, card.id, card.name, card.image, card.priceUsd, card.setName]
  );
  return getChase(machineId);
}

/**
 * The chase card, if its own jar can pay for it.
 *
 * It is funded from its escrow, not the rolling pool, so the rolling pool's
 * ceiling is irrelevant here. That is the point of the separate accumulator:
 * a big card can be reached without bending the ladder that protects everyday
 * margin against a raid.
 */
export interface ChasePick {
  card: InventoryCard;
  /** Manual runs end the scheduled period; auto simply debits and continues. */
  mode: "manual" | "auto";
  costUsd: number;
}

/**
 * What the jar can pay for right now.
 *
 * Manual: the scheduled card, once the jar covers it AND enough of the period
 * has passed. Auto: the most valuable card in stock the jar can afford, which
 * churns inventory upward as the jar fills and drops back after a release.
 *
 * The pool passed in must already have the blacklist applied.
 */
/**
 * Weighted pick for auto churn.
 *
 * Price alone would surface the single most expensive card every time. Instead
 * weight by how many copies are held (depth is what needs moving) and by
 * printed rarity, then draw. Cheap and plentiful wins more often, scarce cards
 * still appear.
 */
export function weightedAutoPick(
  eligible: InventoryCard[],
  weights: Record<RarityBand, number>,
  /** Ceiling of the allowed band, used to scale the value term. */
  ceilingUsd = 0,
  /** 0 ignores value entirely; higher pulls harder toward the ceiling. */
  valueBias = 1.5
): InventoryCard | null {
  if (!eligible.length) return null;
  const top = ceilingUsd > 0 ? ceilingUsd : Math.max(...eligible.map((c) => c.priceUsd), 1);
  const scored = eligible.map((c) => {
    // Depth and rarity say what to move; the value term stops the headline
    // collapsing to a two dollar common just because there are fifty of them.
    const base = Math.max(0, c.quantity) * (weights[bandOf(c.rarity)] ?? 0);
    const valueTerm = valueBias > 0 ? Math.pow(Math.min(1, c.priceUsd / top), valueBias) : 1;
    return { card: c, w: base * valueTerm };
  });
  const total = scored.reduce((s, x) => s + x.w, 0);
  if (total <= 0) {
    // Every weight zeroed out: fall back to the cheapest so play continues.
    return [...eligible].sort((a, b) => a.priceUsd - b.priceUsd)[0] ?? null;
  }
  let r = Math.random() * total;
  for (const x of scored) {
    if (r < x.w) return x.card;
    r -= x.w;
  }
  return scored[scored.length - 1].card;
}

export async function affordableChase(
  machineId: string,
  pool: InventoryCard[],
  /** Revenue in the rolling window. Caps what auto churn may feature. */
  windowRevenueUsd = 0,
  /** Cards at or below this are bulk and never featured as a chase. */
  bulkBandUsd = 2
): Promise<ChasePick | null> {
  const c = await getChase(machineId);
  const coverage = c?.coverageMultiple ?? 2;
  const jar = (c?.fundUsd ?? 0) + (c?.seedUsd ?? 0);

  if (isLive(c)) {
    // Age gate first: at volume the jar fills long before the period is up.
    if (periodElapsed(c) * 100 < c.minAgePct) return null;
    const card = pool.find((p) => p.id === c.cardId && p.quantity > 0);
    if (!card) return null;
    // Goal is locked to the value recorded when the card was chosen. Pricing it
    // live meant a card appreciating faster than the jar filled would walk its
    // own target away and sit on the board unwinnable.
    const cost = (c.cardValue ?? card.priceUsd) * coverage;
    return jar >= cost ? { card, mode: "manual", costUsd: cost } : null;
  }

  // Auto: the standing target drops as soon as the jar covers it. Selection
  // already happened in ensureAutoTarget; this is purely the affordability gate.
  const target = currentTarget(c);
  if (!target?.cardId) return null;
  const card = pool.find((p) => p.id === target.cardId && p.quantity > 0);
  if (!card) return null;
  const cost = (target.cardValue ?? card.priceUsd) * coverage;
  return jar >= cost ? { card, mode: "auto", costUsd: cost } : null;
}
