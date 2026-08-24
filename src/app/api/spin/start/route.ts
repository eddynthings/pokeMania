import { NextRequest, NextResponse } from "next/server";
import { attemptClaim, startSpin } from "@/lib/game/claim";
import { refundCredit, spendCredit } from "@/lib/credits/ledger";
import { recordRevenue } from "@/lib/matrix/engine";
import { contributeToFund } from "@/lib/chase";
import { checkSpinRate, recordSpinAttempt } from "@/lib/ratelimit";
import { readSettings } from "@/app/api/settings/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Begin a pull and claim its cards.
 *
 * A pull returns however many cards the Reveal setting asks for, and costs one
 * credit PER CARD. That is the only arrangement that keeps the economy intact:
 * coverage, the ladder and the premium rate are all expressed per card, so a
 * ten card pull on a single credit would multiply payout tenfold against
 * unchanged revenue.
 *
 * Each card is claimed independently, so one losing its race does not spoil the
 * rest. Credits for cards that could not be filled are refunded.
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

    const rate = await checkSpinRate(userId);
    if (!rate.ok) {
      return NextResponse.json(
        {
          error: rate.reason,
          retryAfterMs: rate.retryAfterMs,
          message:
            rate.reason === "too_fast"
              ? "That was very quick. Give it a moment."
              : "You have hit the spin limit for now. Try again shortly.",
        },
        { status: 429, headers: { "Retry-After": String(Math.ceil(rate.retryAfterMs / 1000)) } }
      );
    }

    const settings = await readSettings();
    const perPull = Math.max(1, Math.min(10, settings.reveal.cardsPerReveal ?? 1));

    const cards: unknown[] = [];
    let charged = 0;
    let status: string = "claiming";
    let attempts = 0;

    for (let i = 0; i < perPull; i++) {
      const spin = await startSpin({
        userId,
        machineId,
        idempotencyKey: perPull === 1 ? idempotencyKey : `${idempotencyKey}#${i}`,
      });

      if (spin.status === "claiming" && spin.attempts === 0) {
        const paid = await spendCredit({ userId, reference: spin.id });
        if (!paid.ok) {
          // Ran out partway. Keep what was already claimed rather than failing
          // the whole pull, and tell the client how many it actually got.
          if (i === 0) {
            return NextResponse.json(
              { error: "insufficient_credits", credits: paid.balance, needed: perPull },
              { status: 402 }
            );
          }
          break;
        }
        charged += 1;
        const toFund = await contributeToFund(machineId, paid.recognisedUsd);
        await recordRevenue({
          amountUsd: Math.max(0, paid.recognisedUsd - toFund),
          userId,
          reference: spin.id,
          kind: "spin",
        });
      }

      const result = spin.status === "claiming" ? await attemptClaim(spin.id) : spin;
      attempts += result.attempts;

      if (result.status === "claimed" && result.card) {
        cards.push({ spinId: result.id, card: result.card });
        status = "claimed";
      } else if (result.status === "exhausted") {
        await refundCredit({ userId, reference: result.id });
        if (!cards.length) status = "exhausted";
      }
    }

    await recordSpinAttempt(userId);

    return NextResponse.json({
      status: cards.length ? "claimed" : status,
      requested: perPull,
      charged,
      attempts,
      cards,
      // Single card pulls keep the original shape so existing clients work.
      spinId: (cards[0] as { spinId?: string })?.spinId,
      card: (cards[0] as { card?: unknown })?.card,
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
