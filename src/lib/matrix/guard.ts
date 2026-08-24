import "server-only";
import { getProvider } from "../shopify";
import { applyBlacklist, loadBlacklist } from "../blacklist";
import { modelEconomics, revenuePerSpin, saturationPool } from "./recommendations";
import { getConfig, marginFloorFor, type MatrixConfig, type MatrixTier } from "./engine";

/**
 * Refuses to save a matrix that loses money.
 *
 * Every dial stays adjustable: the operator can run the game tight or generous.
 * What they cannot do is save a combination whose modelled economics pay out
 * more than the credits bring in. The whole business rests on selling bulk
 * through gameplay at well above what the cards are individually worth, and a
 * single careless setting can invert that silently.
 */

export interface GuardIssue {
  field: string;
  message: string;
  /** Value that would have been saved. */
  attempted?: unknown;
  /** Nearest safe value, when there is an obvious one. */
  suggestion?: number | string;
}

export interface GuardResult {
  ok: boolean;
  errors: GuardIssue[];
  warnings: GuardIssue[];
  projection: {
    revenuePerSpinUsd: number;
    expectedPayoutPerSpinUsd: number;
    expectedMarginPct: number;
    impliedMarginFloorPct: number;
  };
}

/** Payout may not exceed this share of a spin's price, whatever the dials say. */
const MAX_PAYOUT_SHARE = 0.6;

/**
 * Largest premium attempt rate that still clears the payout ceiling, given the
 * bulk and premium averages already computed. Telling the operator the number
 * that works beats telling them the one that does not.
 */
function safePremiumRate(
  econ: { averageBulkCardUsd: number; averagePremiumCardUsd: number },
  cfg: MatrixConfig,
  revPerSpin: number
): number {
  const budget = revPerSpin * MAX_PAYOUT_SHARE;
  const spread = econ.averagePremiumCardUsd - econ.averageBulkCardUsd;
  if (spread <= 0) return cfg.premiumAttemptRate;
  const headroom = budget - econ.averageBulkCardUsd;
  if (headroom <= 0) return 0;
  return Math.max(0, Math.floor((headroom / spread) * 1000) / 1000);
}

function normaliseLadder(l: MatrixTier[] | undefined): MatrixTier[] | null {
  if (!l) return null;
  if (!Array.isArray(l) || l.length === 0) return null;
  return [...l].sort((a, b) => a.minRevenueUsd - b.minRevenueUsd);
}

export async function guardMatrixConfig(
  patch: Partial<MatrixConfig>
): Promise<GuardResult> {
  const current = await getConfig();
  const next: MatrixConfig = { ...current, ...patch };
  const ladder = normaliseLadder(next.ladder) ?? current.ladder;
  next.ladder = ladder;

  const errors: GuardIssue[] = [];
  const warnings: GuardIssue[] = [];
  const rev = revenuePerSpin();

  // ---- structural sanity, cheap and unambiguous -------------------------
  if (!(next.coverageMultiplier > 1)) {
    errors.push({
      field: "coverageMultiplier",
      message:
        "Coverage must be greater than 1. At 1 the whole pool can leave as card value, which is a zero margin game.",
      attempted: next.coverageMultiplier,
      suggestion: 9,
    });
  }
  if (next.premiumAttemptRate < 0 || next.premiumAttemptRate > 1) {
    errors.push({
      field: "premiumAttemptRate",
      message: "Premium attempt rate must be between 0 and 1.",
      attempted: next.premiumAttemptRate,
      suggestion: 0.18,
    });
  }
  if (next.windowMinutes < 1) {
    errors.push({
      field: "windowMinutes",
      message: "The revenue window must be at least one minute.",
      attempted: next.windowMinutes,
      suggestion: 60,
    });
  }
  if (ladder.some((t) => t.maxCardValueUsd <= 0 || t.minRevenueUsd < 0)) {
    errors.push({
      field: "ladder",
      message: "Every rung needs a positive card value and a non negative revenue threshold.",
    });
  }
  if (next.jackpotSharePct < 0 || next.jackpotSharePct > 90) {
    errors.push({
      field: "jackpotSharePct",
      message: "Jackpot reserve must be between 0 and 90 percent of revenue.",
      attempted: next.jackpotSharePct,
      suggestion: 30,
    });
  }

  // ---- the money rules ---------------------------------------------------
  if (rev > 0 && next.bulkBandUsd >= rev) {
    errors.push({
      field: "bulkBandUsd",
      message:
        `Bulk band of $${next.bulkBandUsd.toFixed(2)} is at or above the $${rev.toFixed(2)} a spin brings in. ` +
        `Bulk never debits coverage, so a single card could cost more than the player paid.`,
      attempted: next.bulkBandUsd,
      suggestion: Math.max(0.5, Math.floor(rev * 0.6 * 100) / 100),
    });
  }

  const top = ladder[ladder.length - 1];
  if (top && next.bulkBandUsd >= top.maxCardValueUsd) {
    errors.push({
      field: "bulkBandUsd",
      message:
        `Bulk band of $${next.bulkBandUsd.toFixed(2)} swallows the whole ladder, whose top rung is ` +
        `$${top.maxCardValueUsd.toFixed(2)}. Every card would count as bulk and nothing would ever debit coverage.`,
      attempted: next.bulkBandUsd,
      suggestion: Math.max(0.5, Math.floor(top.maxCardValueUsd * 0.1 * 100) / 100),
    });
  }

  // ---- model it against real stock ---------------------------------------
  let projection = {
    revenuePerSpinUsd: rev,
    expectedPayoutPerSpinUsd: 0,
    expectedMarginPct: 100,
    impliedMarginFloorPct: marginFloorFor(next.coverageMultiplier),
    atPoolUsd: 0,
    worstCase: "saturated" as const,
  };

  try {
    const all = await getProvider().listAvailable();
    const playable = applyBlacklist(all, await loadBlacklist());
    // Model at zero revenue: the first rung is the state the store spends most
    // of its time in, and it is where a bad bulk band does the damage.
    // Evaluate where it actually hurts. A cold pool is the safest the game
    // ever gets: the premium band is empty, so the rare contribution is zero
    // and the projection flatters itself. The dangerous state is a saturated
    // pool, where the ceiling is maxed and every eligible spin clears coverage.
    const satPool = saturationPool(next);
    const cold = modelEconomics(playable, next, 0);
    const hot = modelEconomics(playable, next, satPool);
    // Judge on whichever state pays out more.
    const econ =
      hot.expectedPayoutPerSpinUsd >= cold.expectedPayoutPerSpinUsd ? hot : cold;
    projection = { ...projection, ...econ };

    if (rev > 0 && econ.expectedPayoutPerSpinUsd >= rev) {
      errors.push({
        field: "bulkBandUsd",
        message:
          `At a saturated pool ($${econ.atPoolUsd.toFixed(0)}) these settings pay out ` +
          `$${econ.expectedPayoutPerSpinUsd.toFixed(2)} of card value per spin against $${rev.toFixed(2)} ` +
          `of revenue, a margin of ${econ.expectedMarginPct}%. That loses money once the pool fills.`,
        suggestion: Math.max(0.5, Math.floor(rev * 0.5 * 100) / 100),
      });
    } else if (rev > 0 && econ.expectedPayoutPerSpinUsd > rev * MAX_PAYOUT_SHARE) {
      errors.push({
        field: "premiumAttemptRate",
        message:
          `At a saturated pool ($${econ.atPoolUsd.toFixed(0)}) expected payout is ` +
          `$${econ.expectedPayoutPerSpinUsd.toFixed(2)} a spin, more than ` +
          `${Math.round(MAX_PAYOUT_SHARE * 100)}% of the $${rev.toFixed(2)} it earns. ` +
          `Premium rate is what saturation punishes hardest.`,
        attempted: next.premiumAttemptRate,
        suggestion: safePremiumRate(econ, next, rev),
      });
    }

    if (!playable.length) {
      warnings.push({
        field: "blacklist",
        message: "No card is currently winnable, so the machines have nothing to draw from.",
      });
    }
  } catch {
    warnings.push({
      field: "inventory",
      message:
        "Inventory could not be read, so the payout projection was skipped. Structural checks still ran.",
    });
  }

  return { ok: errors.length === 0, errors, warnings, projection };
}
