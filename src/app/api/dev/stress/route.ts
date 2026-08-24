import { NextRequest, NextResponse } from "next/server";
import { getProvider } from "@/lib/shopify";
import { MockShopifyProvider } from "@/lib/shopify/mock";
import { attemptClaim, startSpin } from "@/lib/game/claim";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Concurrency proof, mock mode only.
 *
 * Fires N simultaneous spins against a store that is actively selling the same
 * cards out from under them, then checks the books balance:
 *
 *   unitsAtStart === onShelf + arcadeUnitsClaimed + storefrontUnitsSold
 *
 * If a card were ever handed to two buyers, this identity breaks.
 */
export async function POST(req: NextRequest) {
  const base = getProvider();
  // `instanceof` is unreliable here: hot reload creates a fresh class identity
  // while the provider instance is cached on globalThis. Use the discriminator.
  if (base.kind !== "mock") {
    return NextResponse.json({ error: "stress test is mock-mode only" }, { status: 400 });
  }
  const provider = base as unknown as MockShopifyProvider;

  const { spins = 40, contention = 0.35 } = (await req.json().catch(() => ({}))) ?? {};
  provider.contention = contention;

  const before = provider.__stats();
  const unitsAtStart = before.onShelf + before.arcadeUnitsClaimed + before.storefrontUnitsSold;

  const started = Date.now();
  const results = await Promise.all(
    Array.from({ length: spins }, async (_, i) => {
      const spin = await startSpin({
        userId: `stress-${i}`,
        machineId: ["flex", "neon", "alley"][i % 3],
        idempotencyKey: `stress-${Date.now()}-${i}-${Math.random().toString(36).slice(2)}`,
      });
      const out = await attemptClaim(spin.id);
      return { status: out.status, cardId: out.card?.id ?? null, attempts: out.attempts };
    })
  );

  const after = provider.__stats();
  const unitsAtEnd = after.onShelf + after.arcadeUnitsClaimed + after.storefrontUnitsSold;

  const claimedIds = results.filter((r) => r.status === "claimed").map((r) => r.cardId!);
  const uniqueClaimed = new Set(claimedIds);

  // A 1-of-1 must never appear twice across concurrent spins.
  const uniqueViolations: string[] = [];
  for (const id of uniqueClaimed) {
    const card = await provider.getCard(id);
    const times = claimedIds.filter((c) => c === id).length;
    if (card?.isUnique && times > 1) uniqueViolations.push(`${id} claimed ${times}x`);
  }

  return NextResponse.json({
    spins,
    contention,
    elapsedMs: Date.now() - started,
    outcomes: results.reduce<Record<string, number>>((acc, r) => {
      acc[r.status] = (acc[r.status] ?? 0) + 1;
      return acc;
    }, {}),
    totalCasAttempts: results.reduce((s, r) => s + r.attempts, 0),
    conservation: {
      unitsAtStart,
      unitsAtEnd,
      balanced: unitsAtStart === unitsAtEnd,
      onShelf: after.onShelf,
      arcadeUnitsClaimed: after.arcadeUnitsClaimed,
      storefrontUnitsSold: after.storefrontUnitsSold,
    },
    doubleSell: {
      distinctCardsClaimed: uniqueClaimed.size,
      totalClaims: claimedIds.length,
      oneOfOneViolations: uniqueViolations,
      passed: uniqueViolations.length === 0,
    },
  });
}
