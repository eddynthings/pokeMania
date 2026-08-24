import type { InventoryCard } from "@/lib/shopify/types";
import { DEFAULT_LADDER, type MatrixConfig, type MatrixTier } from "@/lib/matrix/engine";

/**
 * Inventory feasibility analysis.
 *
 * A revenue ladder is only as real as the stock behind it. A rung that raises
 * the ceiling from $100 to $250 is worthless if the store holds nothing priced
 * between those two numbers: the player grinds to it and wins the same cards.
 * This module proves, against live inventory, which rungs actually pay off.
 */

export interface LadderRung extends MatrixTier {
  /** Distinct SKUs in stock at or below this rung's ceiling. */
  eligibleSkus: number;
  /** Units in stock in this rung's own band (previous ceiling, this ceiling]. */
  bandUnits: number;
  /** True when the rung adds nothing new: no stock in its own band. */
  dead: boolean;
}

export interface HistogramBucket {
  upToUsd: number;
  skus: number;
  units: number;
}

export interface InventorySummary {
  totalSkus: number;
  totalUnits: number;
  totalRetailValueUsd: number;
  medianValueUsd: number;
  histogram: HistogramBucket[];
}

export interface FeasibilityReport {
  ladder: LadderRung[];
  inventory: InventorySummary;
  warnings: string[];
}

const HISTOGRAM_EDGES = [1, 5, 10, 25, 50, 100, 250, 500, 1000];

/** Units below this in the bulk band cannot sustain a busy floor. */
const THIN_BULK_UNITS = 200;

/** Share of retail value allowed to sit above the top rung before we complain. */
const UNREACHABLE_VALUE_LIMIT = 0.6;

const round2 = (n: number) => Math.round(n * 100) / 100;

const usd = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Band arithmetic below assumes ascending rungs, and a config row edited by
 * hand cannot be trusted to be sorted.
 */
export function normalizeLadder(cfg: MatrixConfig): MatrixTier[] {
  const stored = cfg.ladder;
  if (!Array.isArray(stored) || stored.length === 0) return DEFAULT_LADDER;
  return [...stored].sort((a, b) => a.minRevenueUsd - b.minRevenueUsd);
}

/** Median across units rather than SKUs: it describes the pool a spin draws from. */
function unitWeightedMedian(cards: InventoryCard[]): number {
  const sorted = [...cards].sort((a, b) => a.priceUsd - b.priceUsd);
  const totalUnits = sorted.reduce((s, c) => s + c.quantity, 0);
  if (totalUnits === 0) return 0;
  const midpoint = totalUnits / 2;
  let seen = 0;
  for (const c of sorted) {
    seen += c.quantity;
    if (seen >= midpoint) return round2(c.priceUsd);
  }
  return round2(sorted[sorted.length - 1].priceUsd);
}

function buildHistogram(cards: InventoryCard[]): HistogramBucket[] {
  const maxValue = cards.reduce((m, c) => Math.max(m, c.priceUsd), 0);
  const topEdge = HISTOGRAM_EDGES[HISTOGRAM_EDGES.length - 1];
  // The tail bucket is open ended, so label it with the priciest card actually
  // in stock instead of an invented ceiling or a non-JSON Infinity.
  const edges =
    maxValue > topEdge ? [...HISTOGRAM_EDGES, Math.ceil(maxValue)] : HISTOGRAM_EDGES;

  let lower = Number.NEGATIVE_INFINITY;
  return edges.map((upToUsd) => {
    const inBucket = cards.filter((c) => c.priceUsd > lower && c.priceUsd <= upToUsd);
    lower = upToUsd;
    return {
      upToUsd,
      skus: inBucket.length,
      units: inBucket.reduce((s, c) => s + c.quantity, 0),
    };
  });
}

function buildWarnings(
  cards: InventoryCard[],
  cfg: MatrixConfig,
  ladder: LadderRung[],
  inventory: InventorySummary
): string[] {
  const warnings: string[] = [];

  if (inventory.totalUnits === 0) {
    warnings.push(
      "No units are in stock, so every rung of the ladder is unreachable. Sync inventory before opening the floor."
    );
    return warnings;
  }

  for (const rung of ladder) {
    if (!rung.dead) continue;
    warnings.push(
      `Dead rung: ${usd(rung.minRevenueUsd)} revenue raises the ceiling to ${usd(
        rung.maxCardValueUsd
      )} but no stock sits in that band, so players who grind to it win nothing new. Restock in that price range or drop the rung.`
    );
  }

  const bulkUnits = cards
    .filter((c) => c.priceUsd <= cfg.bulkBandUsd)
    .reduce((s, c) => s + c.quantity, 0);
  if (bulkUnits < THIN_BULK_UNITS) {
    warnings.push(
      `Thin bulk band: only ${plural(bulkUnits, "unit", "units")} at or below ${usd(
        cfg.bulkBandUsd
      )}, under the ${THIN_BULK_UNITS} unit floor for sustained play. Most spins land here, so it drains first. Restock cheap singles or raise bulkBandUsd.`
    );
  }

  const topCeiling = ladder.length ? ladder[ladder.length - 1].maxCardValueUsd : 0;
  const unreachable = cards.filter((c) => c.priceUsd > topCeiling);
  if (unreachable.length > 0) {
    const units = unreachable.reduce((s, c) => s + c.quantity, 0);
    const value = round2(unreachable.reduce((s, c) => s + c.priceUsd * c.quantity, 0));
    warnings.push(
      `Unreachable stock: ${plural(unreachable.length, "SKU", "SKUs")} (${plural(
        units,
        "unit",
        "units"
      )}, ${usd(value)} retail) are priced above the top rung ceiling of ${usd(
        topCeiling
      )} and can never be won. Add a higher rung or pull them from the arcade catalogue.`
    );

    const share = value / inventory.totalRetailValueUsd;
    if (share > UNREACHABLE_VALUE_LIMIT) {
      warnings.push(
        `${(share * 100).toFixed(1)} percent of total retail value sits above the top rung of ${usd(
          topCeiling
        )}. Most of the money on the shelf is dead weight to the game. Extend the ladder or rebalance the catalogue.`
      );
    }
  }

  return warnings;
}

export function analyzeFeasibility(
  cards: InventoryCard[],
  cfg: MatrixConfig
): FeasibilityReport {
  const tiers = normalizeLadder(cfg);

  let previousCeiling = Number.NEGATIVE_INFINITY;
  const ladder: LadderRung[] = tiers.map((tier) => {
    const ceiling = tier.maxCardValueUsd;
    const inBand = cards.filter((c) => c.priceUsd > previousCeiling && c.priceUsd <= ceiling);
    const bandUnits = inBand.reduce((s, c) => s + c.quantity, 0);
    previousCeiling = ceiling;
    return {
      minRevenueUsd: tier.minRevenueUsd,
      maxCardValueUsd: ceiling,
      eligibleSkus: cards.filter((c) => c.priceUsd <= ceiling).length,
      bandUnits,
      dead: bandUnits === 0,
    };
  });

  const inventory: InventorySummary = {
    totalSkus: cards.length,
    totalUnits: cards.reduce((s, c) => s + c.quantity, 0),
    totalRetailValueUsd: round2(cards.reduce((s, c) => s + c.priceUsd * c.quantity, 0)),
    medianValueUsd: unitWeightedMedian(cards),
    histogram: buildHistogram(cards),
  };

  return {
    ladder,
    inventory,
    warnings: buildWarnings(cards, cfg, ladder, inventory),
  };
}
