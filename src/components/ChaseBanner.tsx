"use client";

import { useEffect, useState } from "react";
import { Crown, Clock } from "@phosphor-icons/react";

interface PublicChase {
  active: boolean;
  progressPct: number | null;
  name: string | null;
  image: string | null;
  set: string | null;
  valueUsd: number | null;
  period: "day" | "week" | "month";
  endsAt: string | null;
  claimed: boolean;
}

const PERIOD_WORD = { day: "today", week: "this week", month: "this month" } as const;

function timeLeft(iso: string | null): string | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3_600_000);
  if (h >= 48) return `${Math.floor(h / 24)} days left`;
  if (h >= 1) return `${h} hours left`;
  return `${Math.max(1, Math.floor(ms / 60_000))} minutes left`;
}

/**
 * The featured prize. Shows the card and nothing else: no unlock threshold, no
 * progress, no odds. Players see what is up for grabs, never the mechanism.
 */
export default function ChaseBanner({ machineId }: { machineId: string }) {
  const [chase, setChase] = useState<PublicChase | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`/api/chase?machineId=${encodeURIComponent(machineId)}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = (await res.json()) as PublicChase;
        if (alive) setChase(json);
      } catch {
        /* banner is decorative, stay silent */
      }
    })();
    return () => {
      alive = false;
    };
  }, [machineId]);

  if (!chase?.active) return null;
  const left = timeLeft(chase.endsAt);

  return (
    <div className="mx-auto flex w-full max-w-[560px] items-center gap-3.5 rounded-panel border border-white/15 bg-black/55 p-3 backdrop-blur-md sm:gap-4 sm:p-4">
      {chase.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={chase.image}
          alt={chase.name ?? "Chase card"}
          className="w-14 shrink-0 rounded-lg shadow-lift2 sm:w-16"
        />
      )}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[#f2b544]">
          <Crown size={13} weight="fill" />
          Up for grabs {PERIOD_WORD[chase.period]}
        </p>
        <p className="mt-0.5 truncate text-[16px] font-extrabold text-white">{chase.name}</p>
        <p className="mt-0.5 truncate text-[12px] text-white/60">
          {chase.set}
          {chase.valueUsd != null ? ` · $${chase.valueUsd.toFixed(2)} market` : ""}
        </p>
        {/* Opt in only. Null means the merchant chose not to show the jar. */}
        {chase.progressPct != null && (
          <span className="mt-2 block">
            <span className="block h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              <span
                className="block h-full rounded-full bg-[#f2b544] transition-[width] duration-700"
                style={{ width: `${chase.progressPct}%` }}
              />
            </span>
            <span className="mt-1 block text-[11px] font-semibold text-white/55">
              Unlocks at {chase.progressPct}%
            </span>
          </span>
        )}
      </div>
      {left && (
        <span className="hidden shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[11.5px] font-semibold text-white/80 sm:inline-flex">
          <Clock size={13} weight="bold" />
          {left}
        </span>
      )}
    </div>
  );
}
