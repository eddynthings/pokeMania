import { NextResponse } from "next/server";
import { getProvider } from "@/lib/shopify";
import { getConfig } from "@/lib/matrix/engine";
import { analyzeFeasibility } from "@/lib/matrix/feasibility";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Does the revenue ladder actually work against the stock on hand? Reports
 * dead rungs, unreachable cards, and where the inventory value really sits.
 */
export async function GET() {
  let cards;
  let config;
  try {
    cards = await getProvider().listAvailable();
    config = await getConfig();
  } catch (e) {
    // Misconfigured live mode should read as setup guidance, not a stack trace.
    return NextResponse.json(
      {
        error: String(e instanceof Error ? e.message : e),
        hint: "Check GET /api/shopify/status for what is missing.",
      },
      { status: 503 }
    );
  }

  return NextResponse.json(analyzeFeasibility(cards, config));
}
