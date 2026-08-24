import { NextRequest, NextResponse } from "next/server";
import {
  effectiveMarginFloorPct,
  getState,
  profitReport,
  setConfig,
  type MatrixConfig,
} from "@/lib/matrix/engine";
import { guardMatrixConfig } from "@/lib/matrix/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Live matrix state plus the operator profit view. */
export async function GET(req: NextRequest) {
  const hours = Number(req.nextUrl.searchParams.get("hours") ?? 24);
  const [state, profit] = await Promise.all([getState(), profitReport(hours)]);
  return NextResponse.json({
    state,
    profit,
    explain: {
      rule:
        `Revenue in the last ${state.config.windowMinutes} minutes puts the store on the ` +
        `$${state.rung.minRevenueUsd.toLocaleString()} rung, which allows cards up to ` +
        `$${state.rung.maxCardValueUsd.toFixed(2)}.`,
      ceiling: `After every brake, the highest releasable card right now is $${state.ceilingUsd.toFixed(2)}.`,
      bulk: `Cards at or below $${state.config.bulkBandUsd.toFixed(2)} are always available and never debit the pool.`,
      margin: (() => {
        const floor = effectiveMarginFloorPct(state.config).toFixed(1);
        const m = state.config.coverageMultiplier;
        return state.marginBlocked
          ? `Held back by the ${floor}% margin floor (${m}x coverage), not the ladder.`
          : `Window margin is ${state.marginPct == null ? "n/a" : state.marginPct + "%"}, floor is ${floor}% (${m}x coverage).`;
      })(),
      nextRung: state.nextRung
        ? `Next rung at $${state.nextRung.minRevenueUsd.toLocaleString()} revenue unlocks $${state.nextRung.maxCardValueUsd.toFixed(2)} cards.`
        : "Top rung reached.",
    },
  });
}

/** Tune the matrix without a redeploy. */
export async function PATCH(req: NextRequest) {
  try {
    const patch = (await req.json()) as Partial<MatrixConfig>;
    if (
      patch.premiumAttemptRate !== undefined &&
      (patch.premiumAttemptRate < 0 || patch.premiumAttemptRate > 1)
    ) {
      return NextResponse.json({ error: "premiumAttemptRate must be 0..1" }, { status: 400 });
    }
    if (patch.coverageMultiplier !== undefined && patch.coverageMultiplier < 1) {
      return NextResponse.json({ error: "coverageMultiplier must be >= 1" }, { status: 400 });
    }
    if (patch.ladder && (!Array.isArray(patch.ladder) || patch.ladder.length === 0)) {
      return NextResponse.json({ error: "ladder must be a non-empty array" }, { status: 400 });
    }
    // Every dial is adjustable, but not into a losing game.
    const guard = await guardMatrixConfig(patch);
    if (!guard.ok) {
      return NextResponse.json(
        {
          error: "These settings would lose money and were not saved.",
          errors: guard.errors,
          warnings: guard.warnings,
          projection: guard.projection,
        },
        { status: 422 }
      );
    }

    const config = await setConfig(patch);
    return NextResponse.json({
      ok: true,
      config,
      warnings: guard.warnings,
      projection: guard.projection,
    });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
