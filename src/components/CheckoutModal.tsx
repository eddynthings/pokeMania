"use client";

import { useState } from "react";
import { ArrowLeft, Flask } from "@phosphor-icons/react";
import type { CreditPack } from "@/lib/store";
import { fmtUsd } from "@/lib/shipping";
import { PokeBall } from "./Icons";
import { CurrencyIcon, useCurrency } from "./CurrencyContext";
import { Button, SummaryRow } from "./ui";

export default function CheckoutModal({
  pack,
  onBack,
  onComplete,
}: {
  pack: CreditPack;
  onBack: () => void;
  onComplete: (pack: CreditPack) => void;
}) {
  const [working, setWorking] = useState(false);
  const { currency } = useCurrency();
  const tax = 0;
  const total = pack.priceUsd + tax;

  const run = () => {
    setWorking(true);
    // Brief settle so the state change reads as a transaction, not a jump cut.
    setTimeout(() => onComplete(pack), 480);
  };

  return (
    <div className="fixed inset-0 z-90 grid place-items-center bg-[rgba(14,18,26,0.55)] p-5 backdrop-blur-[7px] animate-rise">
      <div
        className="max-h-[92dvh] w-full max-w-[520px] overflow-y-auto rounded-modal bg-surface p-6 shadow-lift3 animate-popin sm:p-8"
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkout-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="checkout-title" className="mb-1.5 text-2xl font-extrabold tracking-tight">
          Checkout
        </h2>
        <p className="mb-5.5 text-[14.5px] leading-relaxed text-ink-soft">
          Confirm your top-up before paying.
        </p>

        <SummaryRow label={pack.label} value={fmtUsd(pack.priceUsd)} />
        <SummaryRow
          label={`${currency.plural} added`}
          value={
            <span className="inline-flex items-center gap-1.5">
              <CurrencyIcon size={15} />
              {pack.credits}
            </span>
          }
        />
        <SummaryRow label="Estimated tax" value={fmtUsd(tax)} />
        <SummaryRow label="Total" value={fmtUsd(total)} total />

        <div className="mt-4.5 rounded-2xl border border-dashed border-hair-strong bg-sunk px-4 py-3.5 text-[12.5px] leading-relaxed text-ink-soft">
          <strong className="text-ink">
            <Flask size={14} weight="fill" className="mr-1.5 inline align-[-2px]" />
            Test mode.
          </strong>{" "}
          No payment provider is connected. This drops {pack.credits}{" "}
          {pack.credits === 1 ? currency.singular : currency.plural} straight into your account
          so the game loop can be exercised.
        </div>

        <div className="mt-5.5 flex gap-2.5">
          <Button variant="ghost" full onClick={onBack} disabled={working}>
            <ArrowLeft size={16} weight="bold" />
            Back
          </Button>
          <Button variant="primary" full onClick={run} disabled={working}>
            {working ? (
              <>
                <PokeBall size={17} spinning />
                Processing
              </>
            ) : (
              "Complete purchase"
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
