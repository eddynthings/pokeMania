import { NextResponse } from "next/server";
import { getProvider } from "@/lib/shopify";
import { reapExpired } from "@/lib/game/claim";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Live inventory snapshot the arcade is pulling from. Also reaps stale holds. */
export async function GET() {
  const released = await reapExpired().catch(() => 0);

  let provider;
  let cards;
  try {
    provider = getProvider();
    cards = await provider.listAvailable();
  } catch (e) {
    // Misconfigured live mode should read as setup guidance, not a stack trace.
    return NextResponse.json(
      {
        mode: process.env.SHOPIFY_MODE === "live" ? "live" : "mock",
        error: String(e instanceof Error ? e.message : e),
        hint: "Check GET /api/shopify/status for what is missing.",
      },
      { status: 503 }
    );
  }
  const byTier: Record<string, { skus: number; units: number }> = {};
  for (const c of cards) {
    byTier[c.tier] ??= { skus: 0, units: 0 };
    byTier[c.tier].skus++;
    byTier[c.tier].units += c.quantity;
  }
  return NextResponse.json({
    mode: provider.kind,
    releasedExpiredHolds: released,
    totalSkus: cards.length,
    totalUnits: cards.reduce((s, c) => s + c.quantity, 0),
    byTier,
  });
}
