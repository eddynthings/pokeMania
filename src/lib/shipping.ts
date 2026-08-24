/** Shipping model: cards ship in groups of 20. Each group costs a flat fee. */
export const CARDS_PER_GROUP = 20;
export const SHIPPING_PER_GROUP = 6.95;

export function groupsFor(cardCount: number): number {
  return Math.ceil(cardCount / CARDS_PER_GROUP);
}

export function shippingCost(cardCount: number): number {
  if (cardCount <= 0) return 0;
  return +(groupsFor(cardCount) * SHIPPING_PER_GROUP).toFixed(2);
}

/**
 * How many more cards fit in the group the player is currently filling
 * before a new group (and another shipping fee) is triggered.
 */
export function slotsLeftInGroup(cardCount: number): number {
  if (cardCount === 0) return CARDS_PER_GROUP;
  const used = cardCount % CARDS_PER_GROUP;
  return used === 0 ? 0 : CARDS_PER_GROUP - used;
}

export function businessDaysFrom(start: number, days: number): number {
  const d = new Date(start);
  let added = 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    const day = d.getDay();
    if (day !== 0 && day !== 6) added++;
  }
  return d.getTime();
}

export function fmtUsd(n: number): string {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function fmtDate(ts: number): string {
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
