"use client";

import { Storefront, Package, UserCircle, ArrowLeft } from "@phosphor-icons/react";
import { useGame } from "@/lib/store";
import { shippingCost, fmtUsd } from "@/lib/shipping";
import { PokeBall, CreditToken } from "./Icons";
import { Button, Chip, ChipButton } from "./ui";

export default function TopBar({
  view,
  onNavigate,
  onBuyCredits,
}: {
  view: string;
  onNavigate: (v: "arcade" | "account") => void;
  onBuyCredits: () => void;
}) {
  const { state } = useGame();
  const pending = state.vault.length;
  const onAccount = view === "account";

  return (
    <header className="sticky top-0 z-40 flex items-center gap-2.5 border-b border-hair bg-white/85 px-3.5 py-3 backdrop-blur-xl backdrop-saturate-150 sm:px-7">
      <div className="mr-auto flex min-w-0 items-center gap-3">
        <span className="grid size-[38px] shrink-0 place-items-center rounded-full bg-surface shadow-lift2 inset-ring inset-ring-hair">
          <PokeBall size={22} />
        </span>
        <span className="min-w-0">
          <span className="block text-base font-extrabold leading-none tracking-tight">
            Mystery Arcade
          </span>
          <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            Back Streets
          </span>
        </span>
      </div>

      <Chip tone="accent" title="One credit buys one spin">
        <CreditToken />
        <strong className="font-extrabold tabular-nums text-accent-deep">{state.credits}</strong>
        <span className="hidden sm:inline">credit{state.credits === 1 ? "" : "s"}</span>
      </Chip>

      {pending > 0 && (
        <ChipButton
          title="View shipping"
          aria-label={`${pending} cards waiting to ship. View shipping.`}
          onClick={() => onNavigate("account")}
        >
          <Package size={16} weight="duotone" />
          <strong className="font-extrabold tabular-nums text-ink">{pending}</strong>
          <span className="hidden sm:inline">to ship · {fmtUsd(shippingCost(pending))}</span>
        </ChipButton>
      )}

      <Button variant="primary" onClick={onBuyCredits}>
        <Storefront size={17} weight="duotone" />
        <span className="hidden sm:inline">Buy credits</span>
      </Button>
      <Button onClick={() => onNavigate(onAccount ? "arcade" : "account")}>
        {onAccount ? <ArrowLeft size={17} weight="bold" /> : <UserCircle size={17} weight="duotone" />}
        <span className="hidden sm:inline">{onAccount ? "Arcade" : "Account"}</span>
      </Button>
    </header>
  );
}
