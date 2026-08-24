import "server-only";
import { getDb } from "./db";
import type { InventoryCard } from "./shopify/types";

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

  if (input.card === null) {
    await db.query(
      `INSERT INTO chase_cards (machine_id, enabled, period, starts_at, ends_at, updated_at)
       VALUES ($1,$2,$3,NOW(),$4,NOW())
       ON CONFLICT (machine_id) DO UPDATE SET
         enabled = EXCLUDED.enabled, period = EXCLUDED.period,
         card_id = NULL, card_name = NULL, card_image = NULL, card_value = NULL,
         card_set = NULL, claimed_at = NULL, claimed_by = NULL, claimed_spin = NULL,
         starts_at = NOW(), ends_at = EXCLUDED.ends_at, updated_at = NOW()`,
      [input.machineId, input.enabled, period, endsAt]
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
        coverage_multiple, fund_share_pct, show_progress, fund_usd, seed_usd, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW(),$9,NULL,NULL,NULL,$10,$11,$12,0,$13,NOW())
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
    ]
  );
  return (await getChase(input.machineId))!;
}

/** Carve a slice of a spin into this machine's jar. Returns what was taken. */
export async function contributeToFund(
  machineId: string,
  spinRevenueUsd: number
): Promise<number> {
  const c = await getChase(machineId);
  if (!isLive(c) || !(spinRevenueUsd > 0)) return 0;
  const take = Math.round(spinRevenueUsd * (c.fundSharePct / 100) * 100) / 100;
  if (take <= 0) return 0;
  const db = await getDb();
  await db.query(
    `UPDATE chase_cards SET fund_usd = fund_usd + $2, updated_at = NOW() WHERE machine_id = $1`,
    [machineId, take]
  );
  return take;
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

/** Live and still up for grabs. */
export function isLive(c: ChaseCard | null): c is ChaseCard {
  if (!c || !c.enabled || !c.cardId) return false;
  if (c.claimedAt) return false;
  if (c.endsAt && new Date(c.endsAt).getTime() < Date.now()) return false;
  return true;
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
  const live = isLive(c);
  return {
    active: live,
    // Progress is opt in. Off means the player is told nothing about the jar.
    progressPct: live && c!.showProgress ? fundProgressPct(c!) : null,
    name: live ? c!.cardName : null,
    image: live ? c!.cardImage : null,
    set: live ? c!.cardSet : null,
    valueUsd: live ? c!.cardValue : null,
    period: c?.period ?? "week",
    endsAt: live ? c!.endsAt : null,
    claimed: Boolean(c?.claimedAt),
  };
}

/** Chase cards are held out of ordinary pulls across every machine. */
export async function reservedCardIds(): Promise<Set<string>> {
  const all = await listChase();
  return new Set(all.filter(isLive).map((c) => c.cardId!));
}

/**
 * The chase card, if its own jar can pay for it.
 *
 * It is funded from its escrow, not the rolling pool, so the rolling pool's
 * ceiling is irrelevant here. That is the point of the separate accumulator:
 * a big card can be reached without bending the ladder that protects everyday
 * margin against a raid.
 */
export async function affordableChase(
  machineId: string,
  pool: InventoryCard[]
): Promise<InventoryCard | null> {
  const c = await getChase(machineId);
  if (!isLive(c)) return null;
  const card = pool.find((p) => p.id === c.cardId && p.quantity > 0);
  if (!card) return null;
  // Use live market value, not the value stored when it was scheduled.
  const target = card.priceUsd * c.coverageMultiple;
  return c.fundUsd + c.seedUsd >= target ? card : null;
}
