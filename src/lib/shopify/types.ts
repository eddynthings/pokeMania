/**
 * Inventory provider contract.
 *
 * The arcade competes with the public storefront for the same stock, so the
 * ONLY safe claim primitive is a compare-and-swap against Shopify's own
 * inventory. A local database lock would not stop a storefront checkout.
 *
 * Shopify exposes this via `inventorySetQuantities`:
 *   - API 2026-04+ : `changeFromQuantity` (mandatory; null opts out of the check)
 *   - older        : `compareQuantity` / `ignoreCompareQuantity`
 * A stale compare fails the mutation, which is exactly the signal we want.
 */

export type Tier = "Common" | "Uncommon" | "Rare" | "Ultra Rare" | "Grail";

export interface InventoryCard {
  /** Stable arcade-side id. */
  id: string;
  productId: string;
  variantId: string;
  inventoryItemId: string;
  locationId: string;
  sku: string;

  name: string;
  setName: string;
  number: string;
  rarity: string;
  tier: Tier;
  image: string;
  priceUsd: number;

  /** Available quantity at the moment it was read. */
  quantity: number;
  /** True for 1-of-1 singles. Stocked SKUs carry quantity > 1. */
  isUnique: boolean;

  /** What the shop paid, from Shopify inventoryItem.unitCost. Null if unset. */
  unitCostUsd?: number | null;

  /** Raw Shopify product tags, used by blacklist rules. */
  tags?: string[];

  /** Display-only extras, from product tags/metafields when present. */
  hp?: string | null;
  types?: string[];
  artist?: string | null;
  year?: string | null;
}

export type ClaimOutcome =
  /** We atomically took one unit. The storefront can no longer sell it. */
  | { ok: true; card: InventoryCard; remaining: number }
  /** Someone else changed the quantity first. Re-roll onto another card. */
  | { ok: false; reason: "stale"; actualQuantity: number | null }
  /** Card is gone entirely. */
  | { ok: false; reason: "out_of_stock" }
  /** Transport/API failure. Safe to retry. */
  | { ok: false; reason: "error"; detail: string };

export interface CreateOrderInput {
  spinId: string;
  card: InventoryCard;
  customer: { id?: string; email: string; name?: string };
  /** Recorded on the order so finance can reconcile game plays. */
  creditsSpent: number;
  note?: string;
}

export interface CreatedOrder {
  orderId: string;
  orderNumber: string | null;
}

export interface InventoryProvider {
  readonly kind: "mock" | "live";

  /** Cards with quantity > 0, used to build the pull pool. */
  listAvailable(limit?: number): Promise<InventoryCard[]>;

  getCard(cardId: string): Promise<InventoryCard | null>;

  /**
   * Atomically decrement one unit, asserting the quantity we expect.
   * This is the claim gate. Everything else is bookkeeping.
   */
  claimOne(cardId: string, expectedQuantity: number): Promise<ClaimOutcome>;

  /** Give a unit back when a spin is abandoned or expires. */
  release(cardId: string, expectedQuantity: number): Promise<ClaimOutcome>;

  /** Flip the product to sold/unavailable once it hits zero. */
  markSoldOut(cardId: string): Promise<void>;

  /** Convert a held reservation into a real order for fulfillment. */
  createOrder(input: CreateOrderInput): Promise<CreatedOrder>;
}
