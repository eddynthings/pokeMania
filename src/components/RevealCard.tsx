"use client";

import { Truck, Receipt, Sparkle, ArrowRight } from "@phosphor-icons/react";
import { TIER_COLOR } from "@/lib/tiers";
import type { WonCard } from "@/lib/types";
import { machineById } from "@/lib/machines";
import { CARDS_PER_GROUP, fmtUsd, shippingCost, slotsLeftInGroup } from "@/lib/shipping";
import { Button, cx } from "./ui";

function Stat({ k, v, small }: { k: string; v: string; small?: boolean }) {
  return (
    <div className="border-b border-hair px-3 pb-1 pt-3.5 not-first:border-l max-[560px]:odd:border-l-0">
      <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-ink-faint">{k}</div>
      <div className={cx("mt-0.5 font-bold tracking-tight", small ? "text-[13px]" : "text-[15px]")}>
        {v}
      </div>
    </div>
  );
}

export default function RevealCard({
  card,
  vaultCount,
  orderNumber,
  onKeepPlaying,
  onShip,
}: {
  card: WonCard;
  vaultCount: number;
  orderNumber?: string | null;
  onKeepPlaying: () => void;
  onShip: () => void;
}) {
  const color = TIER_COLOR[card.tier];
  const isHit = card.tier === "Ultra Rare" || card.tier === "Grail";
  const machine = machineById(card.machineId);
  const slots = slotsLeftInGroup(vaultCount);

  return (
    <div className="grid flex-1 place-items-center bg-[radial-gradient(1100px_460px_at_50%_-8%,var(--color-accent-wash),transparent_68%)] px-4 py-6 sm:px-8 sm:py-11">
      <div className="w-full max-w-[980px] overflow-hidden rounded-modal bg-surface shadow-lift3 animate-popin">
        <div
          className="flex items-center justify-center gap-2.5 px-6 py-4 text-[11.5px] font-extrabold uppercase tracking-[0.2em]"
          style={{ background: `${color}18`, color }}
        >
          {isHit && <Sparkle size={15} weight="fill" />}
          {isHit ? "Big pull" : "You pulled"} · {machine.name}
        </div>

        <div className="grid gap-5 p-5 sm:gap-9 sm:p-8 min-[821px]:grid-cols-[minmax(0,0.78fr)_minmax(0,1fr)]">
          <div className={cx("card-land relative overflow-hidden rounded-card bg-sunk [perspective:1200px]", isHit && "holo-sweep")}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={card.image} alt={card.name} className="block h-auto w-full" />
          </div>

          <div>
            <span
              className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.1em]"
              style={{ background: `${color}1f`, color }}
            >
              {card.tier}
            </span>
            <h2 className="mb-1 mt-3.5 text-[clamp(28px,3.4vw,38px)] font-extrabold leading-none tracking-tighter">
              {card.name}
            </h2>
            <div className="text-sm font-medium text-ink-faint">
              {card.set} · {card.number}
              {card.year ? ` · ${card.year}` : ""}
            </div>

            <div className="my-5.5 grid grid-cols-2 border-t border-hair sm:grid-cols-4">
              <Stat k="Rarity" v={card.rarity || "n/a"} />
              <Stat k="HP" v={card.hp ?? "n/a"} />
              <Stat k="Type" v={card.types.length ? card.types.join(" / ") : "n/a"} />
              <Stat k="Illustrator" v={card.artist ?? "n/a"} small />
            </div>

            <div className="mb-4 flex flex-wrap items-baseline gap-3 rounded-card border border-accent-line bg-accent-wash px-4.5 py-4">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-accent-deep">
                Market value
              </span>
              <span className="text-[34px] font-extrabold tracking-tighter tabular-nums text-accent-deep">
                {fmtUsd(card.market)}
              </span>
              <span className="basis-full text-xs leading-relaxed text-ink-soft">
                Live TCGplayer market price for a raw copy. Not a guaranteed
                buyback or resale price.
              </span>
            </div>

            {orderNumber && (
              <div className="mb-3 flex items-start gap-3 rounded-2xl bg-good-wash px-4 py-3.5 text-[13px] leading-relaxed text-good">
                <Receipt size={17} weight="duotone" className="mt-0.5 shrink-0 text-t-uncommon" />
                <span>
                  Reserved and marked sold in Shopify · order{" "}
                  <strong className="text-[#235235]">{orderNumber}</strong>
                </span>
              </div>
            )}

            <div className="mb-3 flex items-start gap-3 rounded-2xl bg-sunk px-4 py-3.5 text-[13px] leading-relaxed text-ink-soft">
              <Truck size={17} weight="duotone" className="mt-0.5 shrink-0 text-ink-faint" />
              <span>
                This card is yours and <strong className="text-ink">will be shipped</strong>. It is
                in your vault at {vaultCount}/{CARDS_PER_GROUP} for this group.{" "}
                {slots > 0
                  ? `${slots} more card${slots === 1 ? "" : "s"} fit in this ${fmtUsd(
                      shippingCost(1)
                    )} shipment.`
                  : `This group is full, so the next card starts a new one at ${fmtUsd(
                      shippingCost(1)
                    )}.`}
              </span>
            </div>

            <div className="mt-4.5 flex flex-wrap gap-2.5">
              <Button variant="primary" size="lg" className="min-w-[168px] flex-1" onClick={onKeepPlaying}>
                Play again
                <ArrowRight size={17} weight="bold" />
              </Button>
              <Button size="lg" className="min-w-[168px] flex-1" onClick={onShip}>
                Ship {vaultCount} card{vaultCount === 1 ? "" : "s"} ·{" "}
                {fmtUsd(shippingCost(vaultCount))}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
