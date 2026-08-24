import "server-only";
import raw from "./cards.json";
import type { Card, WonCard } from "./types";
import type { Tier } from "./tiers";
import { TIER_ORDER } from "./tiers";
import type { Machine } from "./machines";
import { oddsFor } from "./machines.server";

export const CARD_POOL = raw as Card[];

/** Muted, functional tier encoding. Deliberately avoids neon and purple. */
function byTier(tier: Tier): Card[] {
  return CARD_POOL.filter((c) => c.tier === tier);
}

/** Weighted tier roll, then a uniform pick inside that tier. */
export function rollCard(machine: Machine): Card {
  const odds = oddsFor(machine.id);
  const entries = TIER_ORDER.map((t) => [t, odds[t] ?? 0] as const).filter(
    ([t, w]) => w > 0 && byTier(t).length > 0
  );
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  let chosen: Tier = "Common";
  for (const [t, w] of entries) {
    if (r < w) {
      chosen = t;
      break;
    }
    r -= w;
  }
  const bucket = byTier(chosen);
  return bucket[Math.floor(Math.random() * bucket.length)];
}

export function toWonCard(card: Card, machineId: string): WonCard {
  return {
    ...card,
    uid: `${card.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    wonAt: Date.now(),
    machineId,
  };
}

/** Odds shown on the cabinet, normalised to percentages. */
/** Server-side only. Never send raw percentages to the browser. */
export function oddsTable(machineId: string): { tier: Tier; pct: number }[] {
  const odds = oddsFor(machineId);
  const total = TIER_ORDER.reduce((s, t) => s + (odds[t] ?? 0), 0);
  return TIER_ORDER.map((t) => ({
    tier: t,
    pct: +(((odds[t] ?? 0) / total) * 100).toFixed(1),
  }));
}
