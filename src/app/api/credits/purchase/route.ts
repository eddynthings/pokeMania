import { NextRequest, NextResponse } from "next/server";
import { readSettings } from "@/app/api/settings/store";
import { grantCredits } from "@/lib/credits/ledger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Record a credit purchase server-side.
 *
 * The matrix gates payouts on revenue, so revenue cannot live in localStorage
 * where a player could edit it. The price is taken from the server-side pack
 * table, never from the request body.
 */
export async function POST(req: NextRequest) {
  try {
    const { packId, userId } = (await req.json()) ?? {};
    // Price is taken from saved settings, never from the request body.
    const settings = await readSettings();
    const pack = settings.packs.find((p) => p.id === packId);
    if (!pack) {
      return NextResponse.json({ error: `unknown pack ${packId}` }, { status: 400 });
    }

    const uid = userId ?? "guest";
    // Deliberately NOT recognised as revenue here. Unspent credits are a
    // liability: counting them would let a player load a large pack, spike the
    // pool, and pull a rare against money that still owes cards.
    const balance = await grantCredits({
      userId: uid,
      credits: pack.credits,
      unitValueUsd: pack.priceUsd / pack.credits,
      reason: "purchase",
      reference: pack.id,
    });

    return NextResponse.json({
      ok: true,
      credits: balance,
      granted: pack.credits,
      chargedUsd: pack.priceUsd,

    });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
