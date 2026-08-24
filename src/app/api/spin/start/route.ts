import { NextRequest, NextResponse } from "next/server";
import { attemptClaim, startSpin } from "@/lib/game/claim";
import { refundCredit, spendCredit } from "@/lib/credits/ledger";
import { recordRevenue } from "@/lib/matrix/engine";
import { contributeToFund } from "@/lib/chase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Begin a spin and try to claim a card.
 *
 * Returns as soon as the card is claimed, or `claiming` if the work budget ran
 * out. The client keeps the vending animation looping and calls again, so the
 * player never sees a stall when the storefront is busy.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { machineId, idempotencyKey, userId = "guest" } = body ?? {};
    if (!machineId || !idempotencyKey) {
      return NextResponse.json(
        { error: "machineId and idempotencyKey are required" },
        { status: 400 }
      );
    }

    const spin = await startSpin({ userId, machineId, idempotencyKey });

    // Charge exactly once per spin. startSpin is idempotent, so a retried
    // request resumes the same spin and must not be charged again.
    if (spin.status === "claiming" && spin.attempts === 0) {
      const paid = await spendCredit({ userId, reference: spin.id });
      if (!paid.ok) {
        return NextResponse.json(
          { error: "insufficient_credits", credits: paid.balance },
          { status: 402 }
        );
      }
      // Revenue is recognised now, when the credit is consumed and a card is
      // actually owed. The rolling window therefore means "cards dispensed
      // recently", which is what the pool is meant to be backing.
      //
      // A slice is carved out first into this machine's chase jar. Carved, not
      // counted twice: the same dollar never backs both a rare and the chase.
      const toFund = await contributeToFund(machineId, paid.recognisedUsd);
      await recordRevenue({
        amountUsd: Math.max(0, paid.recognisedUsd - toFund),
        userId,
        reference: spin.id,
        kind: "spin",
      });
    }

    const result = spin.status === "claiming" ? await attemptClaim(spin.id) : spin;

    // Nothing claimable: hand the credit back rather than keep it.
    if (result.status === "exhausted") {
      await refundCredit({ userId, reference: result.id });
    }

    return NextResponse.json({
      spinId: result.id,
      status: result.status,
      attempts: result.attempts,
      card: result.card,
      expiresAt: result.expiresAt,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const setup = /SHOPIFY_|location|token/i.test(msg);
    return NextResponse.json(
      {
        error: msg,
        ...(setup ? { hint: "Check GET /api/shopify/status for what is missing." } : {}),
      },
      { status: setup ? 503 : 500 }
    );
  }
}
