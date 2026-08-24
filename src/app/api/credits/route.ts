import { NextRequest, NextResponse } from "next/server";
import { getBalance } from "@/lib/credits/ledger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Authoritative balance. The client can read it but never set it. */
export async function GET(req: NextRequest) {
  const userId = req.nextUrl.searchParams.get("userId") ?? "guest";
  return NextResponse.json({ userId, credits: await getBalance(userId) });
}
