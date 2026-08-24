import { NextResponse } from "next/server";
import { buildRecommendations } from "@/lib/matrix/recommendations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Advice for the merchant: what to change, and what to stock. */
export async function GET() {
  try {
    const out = await buildRecommendations();
    return NextResponse.json(out);
  } catch (e) {
    return NextResponse.json(
      {
        error: e instanceof Error ? e.message : String(e),
        hint: "Check GET /api/shopify/status for what is missing.",
      },
      { status: 503 }
    );
  }
}
