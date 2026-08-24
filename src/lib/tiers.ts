/**
 * Client-safe tier presentation.
 *
 * Only names and colours live here. Pull weights, card values and the ladder
 * are server-side: shipping them to the browser would hand players the odds.
 */
export type Tier = "Common" | "Uncommon" | "Rare" | "Ultra Rare" | "Grail";

export const TIER_ORDER: Tier[] = ["Common", "Uncommon", "Rare", "Ultra Rare", "Grail"];

/** Muted, functional tier encoding. Deliberately avoids neon and purple. */
export const TIER_COLOR: Record<Tier, string> = {
  Common: "#8a94a6",
  Uncommon: "#4f9d69",
  Rare: "#3d7ea6",
  "Ultra Rare": "#c2703f",
  Grail: "#c9a227",
};
