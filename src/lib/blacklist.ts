import "server-only";
import { getDb } from "./db";
import type { InventoryCard } from "./shopify/types";

/**
 * Cards held back from the arcade.
 *
 * The usual reason is that stock is earmarked for a convention table or the
 * physical storefront, so it must stay sellable on Shopify while being
 * impossible to win from a machine.
 *
 * Two mechanisms:
 *  - explicit card ids, for picking out individual singles
 *  - rules, so a whole batch can be held back by tagging it in Shopify
 *    instead of ticking hundreds of boxes here
 *
 * This module is server-only. The blacklist must never reach the browser: it
 * would tell a player exactly which cards the machines cannot produce.
 */

export type RuleKind = "tag" | "min_value" | "sku_prefix";

export interface BlacklistRule {
  id: number;
  kind: RuleKind;
  value: string;
  reason: string | null;
  enabled: boolean;
}

export interface BlacklistEntry {
  cardId: string;
  cardName: string | null;
  cardValue: number | null;
  reason: string | null;
  addedAt: string;
}

export interface BlacklistSnapshot {
  ids: Set<string>;
  rules: BlacklistRule[];
}

export async function loadBlacklist(): Promise<BlacklistSnapshot> {
  const db = await getDb();
  const [{ rows: cards }, { rows: rules }] = await Promise.all([
    db.query<{ card_id: string }>(`SELECT card_id FROM blacklist_cards`),
    db.query(`SELECT * FROM blacklist_rules WHERE enabled = TRUE ORDER BY id`),
  ]);
  return {
    ids: new Set(cards.map((c) => c.card_id)),
    rules: rules.map((r: any) => ({
      id: Number(r.id),
      kind: r.kind as RuleKind,
      value: String(r.value),
      reason: r.reason ?? null,
      enabled: Boolean(r.enabled),
    })),
  };
}

/** Why a card is excluded, or null when it is playable. */
export function blockReason(
  card: InventoryCard,
  snap: BlacklistSnapshot
): string | null {
  if (snap.ids.has(card.id)) return "listed individually";

  for (const r of snap.rules) {
    if (r.kind === "tag") {
      const want = r.value.trim().toLowerCase();
      if ((card.tags ?? []).some((t) => t.trim().toLowerCase() === want)) {
        return `tag "${r.value}"`;
      }
    } else if (r.kind === "min_value") {
      const min = Number(r.value);
      if (Number.isFinite(min) && card.priceUsd >= min) {
        return `value at or above $${min.toFixed(2)}`;
      }
    } else if (r.kind === "sku_prefix") {
      if (card.sku && card.sku.toLowerCase().startsWith(r.value.trim().toLowerCase())) {
        return `SKU starts with "${r.value}"`;
      }
    }
  }
  return null;
}

export function isBlacklisted(card: InventoryCard, snap: BlacklistSnapshot): boolean {
  return blockReason(card, snap) !== null;
}

/** Strip held-back cards out of a pool. */
export function applyBlacklist(
  cards: InventoryCard[],
  snap: BlacklistSnapshot
): InventoryCard[] {
  if (!snap.ids.size && !snap.rules.length) return cards;
  return cards.filter((c) => !isBlacklisted(c, snap));
}

// ------------------------------------------------------------------ mutations

export async function addCards(
  entries: { cardId: string; cardName?: string; cardValue?: number; reason?: string }[],
  addedBy = "admin"
): Promise<number> {
  if (!entries.length) return 0;
  const db = await getDb();
  let n = 0;
  for (const e of entries) {
    await db.query(
      `INSERT INTO blacklist_cards (card_id, card_name, card_value, reason, added_by)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (card_id) DO UPDATE SET reason = EXCLUDED.reason`,
      [e.cardId, e.cardName ?? null, e.cardValue ?? null, e.reason ?? null, addedBy]
    );
    n++;
  }
  return n;
}

export async function removeCards(cardIds: string[]): Promise<number> {
  if (!cardIds.length) return 0;
  const db = await getDb();
  const { rows } = await db.query(
    `DELETE FROM blacklist_cards WHERE card_id = ANY($1::text[]) RETURNING card_id`,
    [cardIds]
  );
  return rows.length;
}

export async function listEntries(): Promise<BlacklistEntry[]> {
  const db = await getDb();
  const { rows } = await db.query(
    `SELECT * FROM blacklist_cards ORDER BY added_at DESC LIMIT 500`
  );
  return rows.map((r: any) => ({
    cardId: r.card_id,
    cardName: r.card_name ?? null,
    cardValue: r.card_value == null ? null : Number(r.card_value),
    reason: r.reason ?? null,
    addedAt: new Date(r.added_at).toISOString(),
  }));
}

export async function addRule(rule: {
  kind: RuleKind;
  value: string;
  reason?: string;
}): Promise<BlacklistRule> {
  const db = await getDb();
  const { rows } = await db.query(
    `INSERT INTO blacklist_rules (kind, value, reason) VALUES ($1,$2,$3) RETURNING *`,
    [rule.kind, rule.value, rule.reason ?? null]
  );
  const r: any = rows[0];
  return {
    id: Number(r.id),
    kind: r.kind,
    value: r.value,
    reason: r.reason ?? null,
    enabled: Boolean(r.enabled),
  };
}

export async function removeRule(id: number): Promise<boolean> {
  const db = await getDb();
  const { rows } = await db.query(
    `DELETE FROM blacklist_rules WHERE id = $1 RETURNING id`,
    [id]
  );
  return rows.length > 0;
}

export async function listRules(): Promise<BlacklistRule[]> {
  const db = await getDb();
  const { rows } = await db.query(`SELECT * FROM blacklist_rules ORDER BY id`);
  return rows.map((r: any) => ({
    id: Number(r.id),
    kind: r.kind,
    value: r.value,
    reason: r.reason ?? null,
    enabled: Boolean(r.enabled),
  }));
}
