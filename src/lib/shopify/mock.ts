import cardsJson from "../cards.json";
import type {
  ClaimOutcome,
  CreateOrderInput,
  CreatedOrder,
  InventoryCard,
  InventoryProvider,
  Tier,
} from "./types";

interface RawCard {
  id: string;
  name: string;
  set: string;
  number: string;
  rarity: string;
  image: string;
  market: number;
  tier: Tier;
  hp?: string | null;
  types?: string[];
  artist?: string | null;
  year?: string;
}

/**
 * In-memory stand-in for a Shopify store.
 *
 * It deliberately fights back: a simulated storefront buys random cards in the
 * background, and `claimOne` can be forced to lose the compare-and-swap. That
 * is the point. It lets the re-roll path be exercised for real instead of only
 * on paper.
 */
export class MockShopifyProvider implements InventoryProvider {
  readonly kind = "mock" as const;

  private cards = new Map<string, InventoryCard>();
  private orders: CreatedOrder[] = [];
  private seq = 1000;
  /** Units removed by the simulated storefront, for conservation checks. */
  storefrontUnitsSold = 0;
  /** Units handed to the arcade via a won CAS. */
  arcadeUnitsClaimed = 0;

  /** 0..1 chance a claim loses the CAS, simulating a storefront race. */
  contention: number;
  /** Storefront buys a random card every N ms. 0 disables. */
  private shopperTimer: ReturnType<typeof setInterval> | null = null;

  constructor(opts: { contention?: number; shopperIntervalMs?: number } = {}) {
    this.contention = opts.contention ?? Number(process.env.MOCK_CONTENTION ?? 0.15);
    this.seed();
    const iv = opts.shopperIntervalMs ?? Number(process.env.MOCK_SHOPPER_MS ?? 0);
    if (iv > 0) this.startStorefront(iv);
  }

  private seed() {
    const raw = cardsJson as RawCard[];
    raw.forEach((c, i) => {
      // Grails and Ultra Rares are 1-of-1; commoner tiers carry duplicate stock.
      const isUnique = c.tier === "Grail" || c.tier === "Ultra Rare";
      const quantity = isUnique ? 1 : 2 + (i % 6);
      this.cards.set(c.id, {
        id: c.id,
        productId: `gid://shopify/Product/${8000000 + i}`,
        variantId: `gid://shopify/ProductVariant/${9000000 + i}`,
        inventoryItemId: `gid://shopify/InventoryItem/${7000000 + i}`,
        locationId: "gid://shopify/Location/1",
        sku: `${c.id}`.toUpperCase(),
        name: c.name,
        setName: c.set,
        number: c.number,
        rarity: c.rarity,
        tier: c.tier,
        image: c.image,
        priceUsd: c.market,
        quantity,
        isUnique,
        // A couple of synthetic tags so blacklist rules are testable offline.
        tags: [c.tier.toLowerCase().replace(" ", "-"), isUnique ? "1of1" : "stocked"],
        // Card shops typically buy well under market. 30 percent is a plausible
        // stand in so the cost denominated mode is testable offline.
        unitCostUsd: Math.round(c.market * 0.3 * 100) / 100,
        hp: c.hp ?? null,
        types: c.types ?? [],
        artist: c.artist ?? null,
        year: c.year ?? null,
      });
    });
  }

  /** Simulated humans buying from the public storefront. */
  startStorefront(intervalMs: number) {
    this.stopStorefront();
    this.shopperTimer = setInterval(() => {
      const live = [...this.cards.values()].filter((c) => c.quantity > 0);
      if (!live.length) return;
      const pick = live[Math.floor(Math.random() * live.length)];
      pick.quantity -= 1;
      this.storefrontUnitsSold++;
      // eslint-disable-next-line no-console
      console.log(`[mock-storefront] bought ${pick.name} -> qty ${pick.quantity}`);
    }, intervalMs);
    if (typeof this.shopperTimer.unref === "function") this.shopperTimer.unref();
  }

  stopStorefront() {
    if (this.shopperTimer) clearInterval(this.shopperTimer);
    this.shopperTimer = null;
  }

  async listAvailable(limit = 500): Promise<InventoryCard[]> {
    return [...this.cards.values()]
      .filter((c) => c.quantity > 0)
      .slice(0, limit)
      .map((c) => ({ ...c }));
  }

  async getCard(cardId: string): Promise<InventoryCard | null> {
    const c = this.cards.get(cardId);
    return c ? { ...c } : null;
  }

  async claimOne(cardId: string, expectedQuantity: number): Promise<ClaimOutcome> {
    const c = this.cards.get(cardId);
    if (!c) return { ok: false, reason: "out_of_stock" };

    // Simulate losing the compare-and-swap to a concurrent storefront checkout.
    if (Math.random() < this.contention && c.quantity > 0) {
      c.quantity -= 1;
      this.storefrontUnitsSold++;
      return { ok: false, reason: "stale", actualQuantity: c.quantity };
    }
    if (c.quantity <= 0) return { ok: false, reason: "out_of_stock" };
    if (c.quantity !== expectedQuantity) {
      return { ok: false, reason: "stale", actualQuantity: c.quantity };
    }

    c.quantity -= 1;
    this.arcadeUnitsClaimed++;
    return { ok: true, card: { ...c }, remaining: c.quantity };
  }

  async release(cardId: string, expectedQuantity: number): Promise<ClaimOutcome> {
    const c = this.cards.get(cardId);
    if (!c) return { ok: false, reason: "out_of_stock" };
    if (c.quantity !== expectedQuantity) {
      return { ok: false, reason: "stale", actualQuantity: c.quantity };
    }
    c.quantity += 1;
    this.arcadeUnitsClaimed--;
    return { ok: true, card: { ...c }, remaining: c.quantity };
  }

  async markSoldOut(cardId: string): Promise<void> {
    const c = this.cards.get(cardId);
    if (c) c.quantity = 0;
  }

  async createOrder(input: CreateOrderInput): Promise<CreatedOrder> {
    const n = ++this.seq;
    const order = { orderId: `gid://shopify/Order/${n}`, orderNumber: `#${n}` };
    this.orders.push(order);
    return order;
  }

  /** Conservation snapshot: units on shelf plus units accounted for. */
  __stats() {
    const onShelf = [...this.cards.values()].reduce((s, c) => s + c.quantity, 0);
    return {
      onShelf,
      storefrontUnitsSold: this.storefrontUnitsSold,
      arcadeUnitsClaimed: this.arcadeUnitsClaimed,
      skus: this.cards.size,
    };
  }

  /** Test helper: force a specific quantity. */
  __setQuantity(cardId: string, q: number) {
    const c = this.cards.get(cardId);
    if (c) c.quantity = q;
  }
}
