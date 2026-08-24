import { NextRequest, NextResponse } from "next/server";
import { abandonSpin } from "@/lib/game/claim";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Player bailed mid-spin. Put the card back so the storefront can sell it. */
export async function POST(req: NextRequest) {
  try {
    const { spinId } = (await req.json()) ?? {};
    if (!spinId) {
      return NextResponse.json({ error: "spinId is required" }, { status: 400 });
    }
    const spin = await abandonSpin(spinId);
    return NextResponse.json({ spinId: spin.id, status: spin.status });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
