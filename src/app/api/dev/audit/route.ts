import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { blockReason, loadBlacklist } from "@/lib/blacklist";
import type { InventoryCard } from "@/lib/shopify/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Recent spins and every compare-and-swap attempt behind them. */
export async function GET() {
  const db = await getDb();
  const { rows: spins } = await db.query(
    `SELECT id, status, machine_id, user_id, attempts, card_id,
            shopify_order_id, created_at, claimed_at, committed_at, expires_at
       FROM spins ORDER BY created_at DESC LIMIT 15`
  );
  const { rows: attempts } = await db.query(
    `SELECT spin_id, card_id, outcome, detail, at
       FROM claim_attempts ORDER BY at DESC LIMIT 40`
  );
  const { rows: tally } = await db.query(
    `SELECT outcome, COUNT(*)::int AS n FROM claim_attempts GROUP BY outcome ORDER BY n DESC`
  );
  const { rows: ext } = await db.query(
    `SELECT COUNT(*)::int AS n FROM external_sales`
  );
  // Integrity check: has any card that is currently held back ever been won?
  // Scans every committed or claimed spin, not just the recent page.
  const snap = await loadBlacklist();
  const { rows: allWon } = await db.query<{ id: string; card_json: string | null }>(
    `SELECT id, card_json FROM spins WHERE status IN ('claimed','committed') AND card_json IS NOT NULL`
  );
  const breaches: { spinId: string; cardId: string; reason: string }[] = [];
  for (const row of allWon) {
    if (!row.card_json) continue;
    try {
      const card = JSON.parse(row.card_json) as InventoryCard;
      const why = blockReason(card, snap);
      if (why) breaches.push({ spinId: row.id, cardId: card.id, reason: why });
    } catch {
      /* unparseable row, skip */
    }
  }

  const { rows: autoRows } = await db.query<{ card_id: string; detail: string }>(
    `SELECT card_id, detail FROM claim_attempts WHERE outcome = 'auto_chase' ORDER BY at DESC LIMIT 500`
  );
  const autoValues = autoRows
    .map((r) => Number(/\$([\d.]+)/.exec(r.detail ?? "")?.[1] ?? NaN))
    .filter((n) => Number.isFinite(n));

  return NextResponse.json({
    autoChase: {
      releases: autoRows.length,
      distinctCards: new Set(autoRows.map((r) => r.card_id)).size,
      minValueUsd: autoValues.length ? Math.min(...autoValues) : null,
      maxValueUsd: autoValues.length ? Math.max(...autoValues) : null,
    },
    blacklistIntegrity: {
      spinsChecked: allWon.length,
      breaches: breaches.length,
      passed: breaches.length === 0,
      sample: breaches.slice(0, 5),
    },
    outcomeTally: tally,
    externalSalesSeen: ext[0]?.n ?? 0,
    spins,
    recentAttempts: attempts,
  });
}
