/**
 * Credit packs. Shared by the client UI and the server revenue recorder, so
 * this must stay framework-neutral: no "use client".
 */
export interface CreditPack {
  id: string;
  priceUsd: number;
  credits: number;
  label: string;
  badge?: string;
}

/** One credit = one spin. Bigger packs lower the per-spin cost. */
export const CREDIT_PACKS: CreditPack[] = [
  { id: "starter", priceUsd: 4.99, credits: 1, label: "Single Rip" },
  { id: "double", priceUsd: 8.99, credits: 2, label: "Double Rip", badge: "Popular" },
  { id: "bulk", priceUsd: 19.98, credits: 5, label: "Five Pack", badge: "Best value" },
];

export function packById(id: string): CreditPack | undefined {
  return CREDIT_PACKS.find((p) => p.id === id);
}
