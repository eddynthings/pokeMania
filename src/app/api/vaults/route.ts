import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * What the shop still owes.
 *
 * Cards are committed the moment they are won, so the copy is already off the
 * shelf and physically yours to post. The player decides when to send a group,
 * which means stock can sit here indefinitely.
 *
 * This deliberately does NOT auto ship. Shipping is charged, and charging a
 * customer for postage they did not ask for is not something an app should do
 * on its own. It surfaces the liability so a merchant can act on it.
 */
export async function GET(req: NextRequest) {
  const days = Math.max(1, Number(req.nextUrl.searchParams.get("days") ?? 14));
  const db = await getDb();

  const { rows } = await db.query<{
    user_id: string;
    cards: number;
    value: string;
    oldest: string;
    newest: string;
  }>(
    `SELECT user_id,
            COUNT(*)::int AS cards,
            COALESCE(SUM((card_json::json->>'priceUsd')::numeric), 0) AS value,
            MIN(committed_at) AS oldest,
            MAX(committed_at) AS newest
       FROM spins
      WHERE status = 'committed' AND card_json IS NOT NULL
      GROUP BY user_id
      ORDER BY MIN(committed_at) ASC
      LIMIT 200`
  );

  const cutoff = Date.now() - days * 86_400_000;
  const vaults = rows.map((r) => {
    const oldest = new Date(r.oldest).getTime();
    return {
      userId: r.user_id,
      cards: Number(r.cards),
      retailValueUsd: Math.round(Number(r.value) * 100) / 100,
      oldestAt: new Date(r.oldest).toISOString(),
      newestAt: new Date(r.newest).toISOString(),
      ageDays: Math.floor((Date.now() - oldest) / 86_400_000),
      overdue: oldest < cutoff,
    };
  });

  const overdue = vaults.filter((v) => v.overdue);
  return NextResponse.json({
    policyDays: days,
    totals: {
      vaults: vaults.length,
      cards: vaults.reduce((s, v) => s + v.cards, 0),
      retailValueUsd:
        Math.round(vaults.reduce((s, v) => s + v.retailValueUsd, 0) * 100) / 100,
    },
    overdue: {
      vaults: overdue.length,
      cards: overdue.reduce((s, v) => s + v.cards, 0),
      retailValueUsd:
        Math.round(overdue.reduce((s, v) => s + v.retailValueUsd, 0) * 100) / 100,
    },
    vaults: vaults.slice(0, 50),
  });
}
