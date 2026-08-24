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
  await db.query(
    `INSERT INTO chase_cards
       (machine_id, enabled, card_id, card_name, card_image, card_value, card_set,
        period, starts_at, ends_at, claimed_at, claimed_by, claimed_spin, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW(),$9,NULL,NULL,NULL,NOW())
     ON CONFLICT (machine_id) DO UPDATE SET
       enabled = EXCLUDED.enabled,
       card_id = EXCLUDED.card_id, card_name = EXCLUDED.card_name,
       card_image = EXCLUDED.card_image, card_value = EXCLUDED.card_value,
       card_set = EXCLUDED.card_set, period = EXCLUDED.period,
       starts_at = NOW(), ends_at = EXCLUDED.ends_at,
       claimed_at = NULL, claimed_by = NULL, claimed_spin = NULL, updated_at = NOW()`,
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
    ]
  );
  return (await getChase(input.machineId))!;
}

export async function markClaimed(params: {
  machineId: string;
  userId: string;
  spinId: string;
}): Promise<void> {
  const db = await getDb();
  await db.query(
    `UPDATE chase_cards SET claimed_at = NOW(), claimed_by = $2, claimed_spin = $3, updated_at = NOW()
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

/** Player-safe projection. Deliberately omits every unlock metric. */
export function toPublic(c: ChaseCard | null): PublicChase {
  const live = isLive(c);
  return {
    active: live,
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
 * The chase card for this machine, if the pool can currently fund it.
 * Returns null when it is not affordable, in which case the spin proceeds
 * normally and the player is told nothing.
 */
export async function affordableChase(
  machineId: string,
  pool: InventoryCard[],
  ceilingUsd: number
): Promise<InventoryCard | null> {
  const c = await getChase(machineId);
  if (!isLive(c)) return null;
  const card = pool.find((p) => p.id === c.cardId && p.quantity > 0);
  if (!card) return null;
  return card.priceUsd <= ceilingUsd ? card : null;
}
