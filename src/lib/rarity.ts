import "server-only";

/**
 * Printed rarity, normalised.
 *
 * Every TCG spells its rarities differently ("Rare Holo", "Super Rare",
 * "Secret Rare", "Illustration Rare", "Leader"). Selection needs stable buckets
 * so weights mean the same thing whichever game a machine draws from.
 */
export type RarityBand =
  | "common"
  | "uncommon"
  | "rare"
  | "holo"
  | "ultra"
  | "secret"
  | "promo";

export const RARITY_BANDS: RarityBand[] = [
  "common",
  "uncommon",
  "rare",
  "holo",
  "ultra",
  "secret",
  "promo",
];

/**
 * Default selection weights. Higher means more likely to be featured.
 *
 * Tuned to move depth first: the shop has many commons and few grails, so
 * churn should lean on what there is stock of, while still surfacing scarce
 * cards often enough to stay interesting.
 */
export const DEFAULT_RARITY_WEIGHTS: Record<RarityBand, number> = {
  common: 1,
  uncommon: 1,
  rare: 0.9,
  holo: 0.7,
  ultra: 0.4,
  secret: 0.2,
  promo: 0.6,
};

/** Longest match wins, so "secret rare" is not read as "rare". */
export function bandOf(rarity: string | null | undefined): RarityBand {
  const r = (rarity ?? "").toLowerCase().trim();
  if (!r) return "common";

  if (/(secret|hyper|rainbow|gold)/.test(r)) return "secret";
  if (/(ultra|special illustration|alternate art|full art|vmax|vstar|ex\b|gx\b|leader|manga)/.test(r))
    return "ultra";
  if (/(holo|illustration rare|amazing|radiant|shiny|super rare|double rare)/.test(r))
    return "holo";
  if (/promo/.test(r)) return "promo";
  if (/uncommon/.test(r)) return "uncommon";
  if (/rare/.test(r)) return "rare";
  return "common";
}

export function parseWeights(raw: unknown): Record<RarityBand, number> {
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return { ...DEFAULT_RARITY_WEIGHTS };
    }
  }
  if (!obj || typeof obj !== "object") return { ...DEFAULT_RARITY_WEIGHTS };
  const out = { ...DEFAULT_RARITY_WEIGHTS };
  for (const b of RARITY_BANDS) {
    const v = Number((obj as Record<string, unknown>)[b]);
    if (Number.isFinite(v) && v >= 0) out[b] = v;
  }
  return out;
}
