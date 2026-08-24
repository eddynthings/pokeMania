import { NextRequest, NextResponse } from "next/server";
import { commitSpin } from "@/lib/game/claim";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Convert the held reservation into a real Shopify order for fulfillment. */
export async function POST(req: NextRequest) {
  try {
    const { spinId, email, name, creditsSpent = 1 } = (await req.json()) ?? {};
    if (!spinId) {
      return NextResponse.json({ error: "spinId is required" }, { status: 400 });
    }
    const spin = await commitSpin(
      spinId,
      { email: email ?? "guest@mystery-arcade.test", name },
      creditsSpent
    );
    return NextResponse.json({
      spinId: spin.id,
      status: spin.status,
      shopifyOrderId: spin.shopifyOrderId,
      card: spin.card,
    });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 409 });
  }
}
