"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { CreditPackSetting, CurrencySettings } from "@/lib/settings";
import { DEFAULT_CURRENCY, DEFAULT_PACKS } from "@/lib/settings";

interface Shape {
  currency: CurrencySettings;
  packs: CreditPackSetting[];
  /** "1 gem" / "3 gems", using whatever the merchant called it. */
  unit: (n: number) => string;
  ready: boolean;
}

const Ctx = createContext<Shape>({
  currency: DEFAULT_CURRENCY,
  packs: DEFAULT_PACKS,
  unit: (n) => `${n} credit${n === 1 ? "" : "s"}`,
  ready: false,
});

/**
 * Player facing currency. The merchant can rename credits to gems or rips and
 * give them their own icon, so nothing in the UI should hardcode the word.
 */
export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  const [currency, setCurrency] = useState<CurrencySettings>(DEFAULT_CURRENCY);
  const [packs, setPacks] = useState<CreditPackSetting[]>(DEFAULT_PACKS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/settings", { cache: "no-store" });
        if (!res.ok) return;
        const body = await res.json();
        if (!alive) return;
        if (body?.settings?.currency) setCurrency(body.settings.currency);
        if (Array.isArray(body?.settings?.packs)) setPacks(body.settings.packs);
      } catch {
        /* fall back to defaults */
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const value = useMemo<Shape>(
    () => ({
      currency,
      packs,
      unit: (n: number) => `${n} ${n === 1 ? currency.singular : currency.plural}`,
      ready,
    }),
    [currency, packs, ready]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCurrency() {
  return useContext(Ctx);
}

/** Merchant icon if set, otherwise the built in coin. */
export function CurrencyIcon({ size = 17 }: { size?: number }) {
  const { currency } = useCurrency();
  if (currency.iconUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        src={currency.iconUrl}
        alt=""
        width={size}
        height={size}
        className="inline-block shrink-0 rounded-full object-contain"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="10.6" fill="#f7d67a" stroke="#b23b33" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="7.4" fill="#fbe9b4" stroke="#d94f45" strokeWidth="1.1" />
      <path d="M4.6 12a7.4 7.4 0 0 1 14.8 0Z" fill="#d94f45" />
      <path d="M4.6 12h14.8" stroke="#b23b33" strokeWidth="1.3" />
      <circle cx="12" cy="12" r="2.5" fill="#fff" stroke="#b23b33" strokeWidth="1.2" />
    </svg>
  );
}
