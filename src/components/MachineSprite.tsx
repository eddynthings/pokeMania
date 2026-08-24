"use client";


import type { Machine } from "@/lib/machines";
import { CurrencyIcon, useCurrency } from "./CurrencyContext";
import { cx } from "./ui";

export default function MachineSprite({
  machine,
  depth,
  onSelect,
}: {
  machine: Machine;
  /** 0 is nearest the camera. Drives the corridor perspective scale. */
  depth: number;
  onSelect: (m: Machine) => void;
}) {
  const { currency } = useCurrency();

  return (
    <button
      className={cx(
        "group relative flex min-w-0 shrink flex-col items-center animate-rise",
        "transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
        "hover:-translate-y-2.5 active:-translate-y-1 active:scale-[0.99]",
        "[filter:drop-shadow(0_24px_26px_rgba(6,10,18,0.75))_contrast(1.08)_saturate(1.12)]",
        `depth-${depth}`
      )}
      style={{ animationDelay: `${depth * 110 + 120}ms` }}
      onClick={() => onSelect(machine)}
      aria-label={`Play ${machine.name} for ${machine.costCredits} credit`}
    >
      <span className="depth-scaled relative flex flex-col items-center">
        <span className="animate-float-soft" style={{ animationDelay: `${depth * 900}ms` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="cabinet-h block"
            src="/machine.png"
            alt={machine.name}
            style={{ filter: `hue-rotate(${machine.hue}deg) saturate(1.05)` }}
            draggable={false}
          />
        </span>

        <span className="reflection-clip -mt-0.5 flex justify-center overflow-hidden" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="cabinet-h block -scale-y-100 opacity-30"
            src="/machine.png"
            alt=""
            style={{ filter: `hue-rotate(${machine.hue}deg) saturate(1.3) blur(3px)` }}
            draggable={false}
          />
        </span>
      </span>

      <span className="mt-3 max-w-full min-w-0 rounded-card border border-hair bg-surface px-3.5 pb-3 pt-2.5 text-center shadow-lift3 transition-shadow duration-300 group-hover:shadow-[0_30px_52px_-20px_rgba(6,10,18,.75)]">
        <span className="block whitespace-nowrap text-[13.5px] font-extrabold tracking-tight">
          {machine.name}
        </span>
        <span className="mt-0.5 block whitespace-nowrap text-[11px] font-medium text-ink-faint">
          {machine.tagline}
        </span>

        {/*
          Qualitative lean only. The real pull weights stay on the server, so
          nothing here can be read out of the bundle to reverse the odds.
        */}
        <span
          className="my-2.5 flex items-center justify-center gap-1"
          role="img"
          aria-label={`Rarity lean ${machine.rarityLean} of 3`}
        >
          {[1, 2, 3].map((n) => (
            <span
              key={n}
              className={cx(
                "h-[5px] w-6 rounded-full",
                n <= machine.rarityLean ? "bg-accent" : "bg-sunk"
              )}
            />
          ))}
        </span>

        <span className="flex items-center justify-center gap-1.5 whitespace-nowrap border-t border-hair pt-2.5 text-[11.5px] font-bold text-accent-deep">
          <CurrencyIcon size={14} />
          {machine.costCredits} {machine.costCredits === 1 ? currency.singular : currency.plural} · always a card
        </span>
      </span>
    </button>
  );
}
