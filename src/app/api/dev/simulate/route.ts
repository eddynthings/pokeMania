import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getConfig, getState, recordRevenue, debitForRelease, drawBand } from "@/lib/matrix/engine";
import { getProvider } from "@/lib/shopify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Economic simulation of the release matrix.
 *
 * Runs N players buying credits and spinning, against the real pool and the
 * real config, and reports what the store actually paid out. This is how the
 * gate gets proven rather than assumed.
 *
 * Mock mode only, and it clears the matrix ledgers first.
 */
export async function POST(req: NextRequest) {
  const provider = getProvider();
  if (provider.kind !== "mock") {
    return NextResponse.json({ error: "simulation is mock-mode only" }, { status: 400 });
  }

  const {
    players = 100,
    packPriceUsd = 19.98,
    spinsPerPlayer = 5,
    reset = true,
  } = (await req.json().catch(() => ({}))) ?? {};

  const db = await getDb();
  if (reset) {
    await db.query(`DELETE FROM coverage_debits`);
    await db.query(`DELETE FROM revenue_events`);
  }

  const cfg = await getConfig();
  const pool = await provider.listAvailable();
  const byValue = [...pool].sort((a, b) => a.priceUsd - b.priceUsd);

  const timeline: {
    step: number;
    event: string;
    revenue: number;
    ceiling: number;
    payout?: number;
  }[] = [];

  let released: { value: number; premium: boolean }[] = [];
  let step = 0;

  for (let p = 0; p < players; p++) {
    await recordRevenue({
      amountUsd: packPriceUsd,
      userId: `sim-${p}`,
      reference: "sim",
    });

    for (let s = 0; s < spinsPerPlayer; s++) {
      step++;
      const band = await drawBand({ userId: `sim-${p}` });
      const eligible = byValue.filter((c) => c.priceUsd <= band.maxValueUsd);
      if (!eligible.length) continue;

      // Weighted toward the top of the allowed band so the cap is stress-tested.
      const pick = band.premiumAllowed
        ? eligible[eligible.length - 1]
        : eligible[Math.floor(Math.random() * eligible.length)];

      const isPremium = pick.priceUsd > cfg.bulkBandUsd;
      released.push({ value: pick.priceUsd, premium: isPremium });

      if (isPremium) {
        await debitForRelease({
          spinId: `sim-${step}`,
          cardId: pick.id,
          cardValueUsd: pick.priceUsd,
          userId: `sim-${p}`,
          config: cfg,
        });
        const st = await getState(cfg);
        timeline.push({
          step,
          event: `premium release $${pick.priceUsd.toFixed(2)}`,
          revenue: st.revenueUsd,
          ceiling: st.ceilingUsd,
          payout: pick.priceUsd,
        });
      }
    }
  }

  const final = await getState(cfg);
  const revenue = players * packPriceUsd;
  const paidOut = released.reduce((s, r) => s + r.value, 0);
  const premiumOut = released.filter((r) => r.premium);
  const biggest = released.reduce((m, r) => Math.max(m, r.value), 0);

  // The invariant the whole design exists to enforce.
  const maxAllowedEver = revenue / cfg.coverageMultiplier;

  return NextResponse.json({
    inputs: { players, packPriceUsd, spinsPerPlayer },
    config: cfg,
    revenueUsd: +revenue.toFixed(2),
    cardsReleased: released.length,
    premiumReleases: premiumOut.length,
    totalCardValueOutUsd: +paidOut.toFixed(2),
    grossMarginUsd: +(revenue - paidOut).toFixed(2),
    grossMarginPct: +(((revenue - paidOut) / revenue) * 100).toFixed(1),
    biggestCardOutUsd: +biggest.toFixed(2),
    invariant: {
      rule: `no single card may exceed revenue / ${cfg.coverageMultiplier}`,
      maxAllowedUsd: +maxAllowedEver.toFixed(2),
      held: biggest <= maxAllowedEver + 0.01,
    },
    finalState: {
      revenueUsd: final.revenueUsd,
      debitedUsd: final.debitedUsd,
      availableUsd: final.availableUsd,
      ceilingUsd: final.ceilingUsd,
    },
    firstPremiumReleases: timeline.slice(0, 8),
  });
}
