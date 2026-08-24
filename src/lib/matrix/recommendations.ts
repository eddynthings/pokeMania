import { getProvider } from "../shopify";
import { applyBlacklist, loadBlacklist } from "../blacklist";
import type { InventoryCard } from "../shopify/types";
import { CREDIT_PACKS } from "../packs";
import { getConfig, getState, marginFloorFor, rungFor, type MatrixConfig } from "./engine";
import { analyzeFeasibility } from "./feasibility";

/**
 * Turns matrix config plus live inventory into plain advice.
 *
 * The matrix is easy to misconfigure into losing money, and nothing about that
 * is obvious from the numbers. The clearest example: raising bulkBandUsd makes
 * more cards "bulk", and bulk never debits coverage, so the store can pay out
 * more than it takes in with no brake and no alarm. This module is the alarm.
 */

export type Severity = "critical" | "warning" | "info" | "ok";

export interface Recommendation {
  id: string;
  severity: Severity;
  title: string;
  /** What is wrong, in one sentence. */
  detail: string;
  /** What to change, concretely. */
  action: string;
  /** Which admin control it relates to, for deep linking. */
  field?: string;
}

export interface EconomicModel {
  revenuePerSpinUsd: number;
  expectedPayoutPerSpinUsd: number;
  expectedMarginPct: number;
  bulkShareOfSpins: number;
  averageBulkCardUsd: number;
  averagePremiumCardUsd: number;
  /** Probability a spin actually hands over a premium card. */
  effectivePremiumRate: number;
  /** Of attempted premiums, the share the pool can currently cover. */
  coverageClearRate: number;
  /** Pooled revenue this model was evaluated at. */
  atPoolUsd: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const usd = (n: number) => `$${n.toFixed(2)}`;

/** Cheapest per-spin price a player can pay. Worst case for the store. */
export function revenuePerSpin(): number {
  const best = CREDIT_PACKS.reduce(
    (m, p) => Math.min(m, p.priceUsd / Math.max(1, p.credits)),
    Infinity
  );
  return Number.isFinite(best) ? round2(best) : 0;
}

/**
 * Expected cost of one spin against real stock.
 *
 * Weighted by units, not SKUs: a spin draws a unit. Bulk and premium are
 * modelled separately because only premium is rate limited.
 */
/**
 * Expected cost of one spin against real stock, at a stated pool level.
 *
 * A spin yields exactly one card, so bulk and premium are a weighted mixture,
 * not a sum. What was missing before is the coverage term: an attempted premium
 * only lands if the pool can absorb value * coverageMultiple, and when it
 * cannot the spin falls back to bulk. Evaluating at pool = 0 hid the rare
 * contribution entirely, because at zero revenue the premium band is empty.
 */
export function modelEconomics(
  cards: InventoryCard[],
  cfg: MatrixConfig,
  poolUsd: number
): EconomicModel {
  const units = (c: InventoryCard) => Math.max(0, c.quantity);
  const ladderCeiling = rungFor(cfg.ladder, poolUsd).maxCardValueUsd;
  const coverageCeiling = poolUsd / Math.max(1, cfg.coverageMultiplier);
  const ceiling = Math.min(ladderCeiling, Math.max(cfg.bulkBandUsd, coverageCeiling));

  const bulk = cards.filter((c) => c.priceUsd <= cfg.bulkBandUsd);
  const premium = cards.filter(
    (c) => c.priceUsd > cfg.bulkBandUsd && c.priceUsd <= ceiling
  );

  const wAvg = (list: InventoryCard[]) => {
    const u = list.reduce((s, c) => s + units(c), 0);
    if (!u) return 0;
    return list.reduce((s, c) => s + c.priceUsd * units(c), 0) / u;
  };

  const averageBulkCardUsd = round2(wAvg(bulk));
  const averagePremiumCardUsd = round2(wAvg(premium));

  // Share of eligible premium stock the pool can actually pay for right now.
  const affordable = premium.filter(
    (c) => c.priceUsd * cfg.coverageMultiplier <= poolUsd
  );
  const affordableUnits = affordable.reduce((s, c) => s + units(c), 0);
  const premiumUnits = premium.reduce((s, c) => s + units(c), 0);
  const coverageClearRate = premiumUnits ? affordableUnits / premiumUnits : 0;

  const attemptRate = premium.length ? cfg.premiumAttemptRate : 0;
  const effectivePremiumRate = attemptRate * coverageClearRate;
  const bulkShare = 1 - effectivePremiumRate;

  const expected =
    bulkShare * averageBulkCardUsd + effectivePremiumRate * averagePremiumCardUsd;
  const rev = revenuePerSpin();

  return {
    revenuePerSpinUsd: rev,
    expectedPayoutPerSpinUsd: round2(expected),
    expectedMarginPct: rev > 0 ? round2(((rev - expected) / rev) * 100) : 0,
    bulkShareOfSpins: round2(bulkShare * 100),
    averageBulkCardUsd,
    averagePremiumCardUsd,
    effectivePremiumRate: round2(effectivePremiumRate * 100) / 100,
    coverageClearRate: round2(coverageClearRate * 100) / 100,
    atPoolUsd: round2(poolUsd),
  };
}

/** Pool level at which the ceiling stops rising. The worst case for margin. */
export function saturationPool(cfg: MatrixConfig): number {
  const top = cfg.ladder[cfg.ladder.length - 1];
  if (!top) return 0;
  // Enough revenue to both reach the top rung and fully fund a card at it.
  return Math.max(top.minRevenueUsd, top.maxCardValueUsd * cfg.coverageMultiplier);
}

export async function buildRecommendations(): Promise<{
  recommendations: Recommendation[];
  economics: EconomicModel;
  headline: { severity: Severity; message: string };
}> {
  const cfg = await getConfig();
  const state = await getState(cfg);
  // Analyse only what a machine can actually hand out.
  const allCards = await getProvider().listAvailable();
  const blacklist = await loadBlacklist();
  const cards = applyBlacklist(allCards, blacklist);
  const heldBack = allCards.length - cards.length;
  const heldBackValue = allCards
    .filter((c) => !cards.includes(c))
    .reduce((s, c) => s + c.priceUsd * Math.max(0, c.quantity), 0);
  const feas = analyzeFeasibility(cards, cfg);
  // Report the worse of today's actual pool and a saturated one, so the
  // headline number is not flattered by a quiet hour.
  const now = modelEconomics(cards, cfg, state.revenueUsd);
  const hot = modelEconomics(cards, cfg, saturationPool(cfg));
  const econ = hot.expectedPayoutPerSpinUsd >= now.expectedPayoutPerSpinUsd ? hot : now;

  const recs: Recommendation[] = [];

  // ---- the big one: is a spin profitable at all -------------------------
  if (econ.revenuePerSpinUsd > 0) {
    const ratio = econ.expectedPayoutPerSpinUsd / econ.revenuePerSpinUsd;
    if (ratio >= 1) {
      recs.push({
        id: "loss-per-spin",
        severity: "critical",
        title: "Every spin loses money",
        detail:
          `A spin brings in ${usd(econ.revenuePerSpinUsd)} but is expected to pay out ` +
          `${usd(econ.expectedPayoutPerSpinUsd)} of card value, a margin of ${econ.expectedMarginPct}%. ` +
          `The bulk band is ${usd(cfg.bulkBandUsd)} and bulk never debits coverage, so nothing stops this.`,
        action:
          `Lower the bulk band below ${usd(econ.averageBulkCardUsd)}, or stock cheaper singles, ` +
          `or raise pack prices. Target payout under ${usd(econ.revenuePerSpinUsd * 0.4)} a spin.`,
        field: "bulkBandUsd",
      });
    } else if (ratio >= 0.6) {
      recs.push({
        id: "thin-margin",
        severity: "warning",
        title: "Margin per spin is thin",
        detail:
          `Expected payout is ${usd(econ.expectedPayoutPerSpinUsd)} against ${usd(econ.revenuePerSpinUsd)} ` +
          `revenue, leaving ${econ.expectedMarginPct}%. That may not cover restocking.`,
        action:
          `Lower the bulk band or reduce the premium attempt rate from ${cfg.premiumAttemptRate}.`,
        field: "bulkBandUsd",
      });
    }
  }

  // ---- bulk band sanity --------------------------------------------------
  if (cfg.bulkBandUsd > econ.revenuePerSpinUsd && econ.revenuePerSpinUsd > 0) {
    recs.push({
      id: "bulk-above-spin-price",
      severity: "critical",
      title: "Bulk band is worth more than a spin costs",
      detail:
        `Bulk is anything at or below ${usd(cfg.bulkBandUsd)}, but a spin only brings in ` +
        `${usd(econ.revenuePerSpinUsd)}. A single bulk card can cost more than the player paid, ` +
        `and bulk is exempt from coverage.`,
      action: `Set the bulk band below ${usd(econ.revenuePerSpinUsd)}.`,
      field: "bulkBandUsd",
    });
  }

  // ---- ladder vs inventory ----------------------------------------------
  for (const rung of feas.ladder) {
    if (rung.dead) {
      recs.push({
        id: `dead-rung-${rung.minRevenueUsd}`,
        severity: "warning",
        title: `Nothing to win at the ${usd(rung.maxCardValueUsd)} rung`,
        detail:
          `Once revenue passes ${usd(rung.minRevenueUsd)} the ceiling rises to ` +
          `${usd(rung.maxCardValueUsd)}, but you hold no stock in that band, so the rung ` +
          `changes nothing for players.`,
        action: `Stock cards priced just under ${usd(rung.maxCardValueUsd)}, or remove this rung.`,
        field: "ladder",
      });
    }
  }

  // ---- pass through the stock warnings the analyzer found ----------------
  for (const [i, w] of feas.warnings.entries()) {
    recs.push({
      id: `stock-${i}`,
      severity: "warning",
      title: "Inventory needs attention",
      detail: w,
      action: "Restock the band named above so the matrix has something to draw from.",
      field: "inventory",
    });
  }

  // ---- config coherence ---------------------------------------------------
  const top = cfg.ladder[cfg.ladder.length - 1];
  if (top && cfg.bulkBandUsd >= top.maxCardValueUsd) {
    recs.push({
      id: "bulk-swallows-ladder",
      severity: "critical",
      title: "The bulk band swallows the whole ladder",
      detail:
        `Bulk is ${usd(cfg.bulkBandUsd)} and the top rung is ${usd(top.maxCardValueUsd)}, ` +
        `so every card counts as bulk and no release ever debits coverage. The matrix is off.`,
      action: `Set the bulk band well below ${usd(top.maxCardValueUsd)}.`,
      field: "bulkBandUsd",
    });
  }
  if (cfg.premiumAttemptRate >= 0.5) {
    recs.push({
      id: "premium-rate-high",
      severity: "warning",
      title: "Premium cards will not feel rare",
      detail:
        `${Math.round(cfg.premiumAttemptRate * 100)}% of spins attempt a premium card. ` +
        `That drains the coverage pool fast and stops big cards ever unlocking.`,
      action: "Drop the premium attempt rate to 0.10 or lower for headline pulls.",
      field: "premiumAttemptRate",
    });
  }
  const floor = marginFloorFor(cfg.coverageMultiplier);
  if (floor < 70) {
    recs.push({
      id: "coverage-low",
      severity: "warning",
      title: "Coverage is permissive",
      detail:
        `Coverage of ${cfg.coverageMultiplier}x implies a ${floor.toFixed(1)}% margin floor. ` +
        `That is the most the pool can pay out.`,
      action: "Most card shops want coverage of 4x or higher, which is a 75% floor.",
      field: "coverageMultiplier",
    });
  }

  if (heldBack > 0) {
    recs.push({
      id: "blacklist-active",
      severity: cards.length === 0 ? "critical" : "info",
      title:
        cards.length === 0
          ? "Everything is blacklisted"
          : `${heldBack} SKU(s) held back from the arcade`,
      detail:
        cards.length === 0
          ? "No card is winnable. Every SKU in stock is excluded, so spins have nothing to draw from."
          : `${heldBack} SKU(s) worth ${usd(heldBackValue)} are excluded, usually for a convention or ` +
            `the physical store. The figures above already ignore them.`,
      action:
        cards.length === 0
          ? "Remove some exclusions, or the machines cannot run."
          : "No action needed unless a ladder rung now has nothing behind it.",
      field: "blacklist",
    });
  }

  const worst: Severity = recs.some((r) => r.severity === "critical")
    ? "critical"
    : recs.some((r) => r.severity === "warning")
      ? "warning"
      : "ok";

  const headline =
    worst === "ok"
      ? {
          severity: "ok" as Severity,
          message: `Matrix looks healthy. Expected margin ${econ.expectedMarginPct}% a spin.`,
        }
      : worst === "critical"
        ? {
            severity: "critical" as Severity,
            message: `${recs.filter((r) => r.severity === "critical").length} setting(s) will lose you money. Fix these before going live.`,
          }
        : {
            severity: "warning" as Severity,
            message: `${recs.length} thing(s) to look at. The matrix works but is not getting the best from your stock.`,
          };

  return { recommendations: recs, economics: econ, headline };
}
