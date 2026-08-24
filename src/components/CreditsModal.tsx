"use client";

import { useState } from "react";
import { Warning, CheckCircle } from "@phosphor-icons/react";
import type { CreditPack } from "@/lib/store";
import { CurrencyIcon, useCurrency } from "./CurrencyContext";
import { fmtUsd } from "@/lib/shipping";
import { Button, cx } from "./ui";

export default function CreditsModal({
  reason,
  onClose,
  onCheckout,
}: {
  /** "empty" when the player tried to play with 0 credits. */
  reason: "empty" | "browse";
  onClose: () => void;
  onCheckout: (pack: CreditPack) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const { currency, packs } = useCurrency();
  const pack = packs.find((p) => p.id === selected) ?? null;

  return (
    <div
      className="fixed inset-0 z-90 grid place-items-center bg-[rgba(14,18,26,0.55)] p-5 backdrop-blur-[7px] animate-rise"
      onClick={onClose}
    >
      <div
        className="max-h-[92dvh] w-full max-w-[520px] overflow-y-auto rounded-modal bg-surface p-6 shadow-lift3 animate-popin sm:p-8"
        role="dialog"
        aria-modal="true"
        aria-labelledby="credits-title"
        onClick={(e) => e.stopPropagation()}
      >
        {reason === "empty" && (
          <div className="mb-4.5 flex items-start gap-3 rounded-2xl border border-accent-line bg-accent-wash px-4 py-3.5 text-[13.5px] font-semibold leading-snug text-accent-deep">
            <Warning size={19} weight="fill" className="mt-px shrink-0" />
            <span>You have no {currency.plural} left. Top up to keep the machines running.</span>
          </div>
        )}

        <h2 id="credits-title" className="mb-1.5 text-2xl font-extrabold tracking-tight">
          {reason === "empty" ? `Out of ${currency.plural}` : `Buy ${currency.plural}`}
        </h2>
        <p className="mb-5.5 text-[14.5px] leading-relaxed text-ink-soft">
          One {currency.singular} buys one spin, and every spin returns a real card from
          store stock. The rarity is the part you are gambling on.
        </p>

        <div className="grid gap-2.5">
          {packs.map((p) => {
            const on = selected === p.id;
            return (
              <button
                key={p.id}
                aria-pressed={on}
                onClick={() => setSelected(p.id)}
                className={cx(
                  "flex items-center gap-4 rounded-card border-[1.5px] px-4 py-4 text-left",
                  "transition-[transform,box-shadow,border-color,background-color] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
                  "hover:-translate-y-0.5 hover:shadow-lift2 active:scale-[0.99]",
                  on
                    ? "border-accent bg-accent-wash shadow-lift2"
                    : "border-hair bg-surface-2 hover:border-hair-strong"
                )}
              >
                <span className="min-w-[78px] text-[22px] font-extrabold tracking-tight tabular-nums">
                  {fmtUsd(p.priceUsd)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-bold">{p.label}</span>
                  <span className="mt-0.5 block text-[12.5px] text-ink-faint">
                    {p.credits} {p.credits === 1 ? currency.singular : currency.plural} ·{" "}
                    {fmtUsd(p.priceUsd / p.credits)} a spin
                  </span>
                </span>
                {on ? (
                  <CheckCircle size={22} weight="fill" className="shrink-0 text-accent" />
                ) : (
                  p.badge && (
                    <span className="shrink-0 rounded-full bg-ink px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.09em] text-white">
                      {p.badge}
                    </span>
                  )
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-5.5 flex gap-2.5">
          <Button variant="ghost" full onClick={onClose}>
            Not now
          </Button>
          <Button variant="primary" full disabled={!pack} onClick={() => pack && onCheckout(pack)}>
            {pack ? `Continue · ${fmtUsd(pack.priceUsd)}` : "Pick a pack"}
          </Button>
        </div>
      </div>
    </div>
  );
}
