import { getAccessToken, shopDomain } from "./auth";
import type {
  ClaimOutcome,
  CreateOrderInput,
  CreatedOrder,
  InventoryCard,
  InventoryProvider,
  Tier,
} from "./types";

const API_VERSION = process.env.SHOPIFY_API_VERSION ?? "2026-07";

/** `changeFromQuantity` replaced `compareQuantity` in API version 2026-04. */
function usesChangeFrom(version: string): boolean {
  const [y, m] = version.split("-").map(Number);
  if (!y || !m) return true;
  return y > 2026 || (y === 2026 && m >= 4);
}

interface GqlError {
  message: string;
}

export class LiveShopifyProvider implements InventoryProvider {
  readonly kind = "live" as const;

  private endpoint: string;
  /** Resolved lazily: the store usually has exactly one location. */
  private locationIdCache: string | null;

  constructor() {
    this.endpoint = `https://${shopDomain()}/admin/api/${API_VERSION}/graphql.json`;
    this.locationIdCache = process.env.SHOPIFY_LOCATION_ID ?? null;
  }

  /** Falls back to the store's first active location so setup needs one less id. */
  private async locationId(): Promise<string> {
    if (this.locationIdCache) return this.locationIdCache;
    const data: any = await this.gql(
      `query { locations(first: 5, includeInactive: false) { nodes { id name } } }`,
      {}
    );
    const first = data?.locations?.nodes?.[0]?.id;
    if (!first) throw new Error("No active Shopify location found on this store");
    this.locationIdCache = first;
    return first;
  }

  private async gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    const token = await getAccessToken();
    const res = await fetch(this.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": token,
      },
      body: JSON.stringify({ query, variables }),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Shopify HTTP ${res.status}: ${await res.text()}`);
    const json = (await res.json()) as { data?: T; errors?: GqlError[] };
    if (json.errors?.length) {
      throw new Error(`Shopify GraphQL: ${json.errors.map((e) => e.message).join("; ")}`);
    }
    if (!json.data) throw new Error("Shopify returned no data");
    return json.data;
  }

  // ---------------------------------------------------------------- reading
  private static LIST = `
    query ArcadeInventory($cursor: String) {
      productVariants(first: 100, after: $cursor, query: "inventory_quantity:>0") {
        pageInfo { hasNextPage endCursor }
        nodes {
          id sku title inventoryQuantity
          price
          product { id title tags productType status }
          inventoryItem { id unitCost { amount } }
          image { url }
          selectedOptions { name value }
        }
      }
    }`;

  async listAvailable(limit = 500): Promise<InventoryCard[]> {
    await this.locationId();
    const out: InventoryCard[] = [];
    let cursor: string | null = null;

    while (out.length < limit) {
      const data: any = await this.gql(LiveShopifyProvider.LIST, { cursor });
      const conn = data.productVariants;
      for (const v of conn.nodes) {
        if (v.product?.status && v.product.status !== "ACTIVE") continue;
        out.push(this.toCard(v));
        if (out.length >= limit) break;
      }
      if (!conn.pageInfo.hasNextPage) break;
      cursor = conn.pageInfo.endCursor;
    }
    return out;
  }

  private toCard(v: any): InventoryCard {
    const tags: string[] = v.product?.tags ?? [];
    const qty = Number(v.inventoryQuantity ?? 0);
    return {
      id: v.id,
      productId: v.product?.id ?? "",
      variantId: v.id,
      inventoryItemId: v.inventoryItem?.id ?? "",
      locationId: this.locationIdCache ?? "",
      sku: v.sku ?? "",
      name: v.product?.title ?? v.title ?? "Card",
      setName: tagValue(tags, "set") ?? v.product?.productType ?? "",
      number: tagValue(tags, "number") ?? "",
      rarity: tagValue(tags, "rarity") ?? "",
      tier: (tagValue(tags, "tier") as Tier) ?? "Common",
      image: v.image?.url ?? "",
      priceUsd: Number(v.price ?? 0),
      quantity: qty,
      // A variant stocked at exactly 1 and tagged 1of1 is treated as unique.
      isUnique: tags.includes("1of1") || qty === 1,
      tags,
      unitCostUsd:
        v.inventoryItem?.unitCost?.amount == null
          ? null
          : Number(v.inventoryItem.unitCost.amount),
      hp: tagValue(tags, "hp"),
      types: (tagValue(tags, "type") ?? "").split("/").filter(Boolean),
      artist: tagValue(tags, "artist"),
      year: tagValue(tags, "year"),
    };
  }

  async getCard(cardId: string): Promise<InventoryCard | null> {
    await this.locationId();
    const data: any = await this.gql(
      `query($id: ID!) {
         productVariant(id: $id) {
           id sku title inventoryQuantity price
           product { id title tags productType status }
           inventoryItem { id unitCost { amount } }
           image { url }
         }
       }`,
      { id: cardId }
    );
    return data.productVariant ? this.toCard(data.productVariant) : null;
  }

  // ---------------------------------------------------------------- the gate
  /**
   * Compare-and-swap the available quantity down by one.
   * A stale compare means a storefront checkout beat us; caller must re-roll.
   */
  async claimOne(cardId: string, expectedQuantity: number): Promise<ClaimOutcome> {
    return this.casQuantity(cardId, expectedQuantity, expectedQuantity - 1, "arcade_claim");
  }

  async release(cardId: string, expectedQuantity: number): Promise<ClaimOutcome> {
    return this.casQuantity(cardId, expectedQuantity, expectedQuantity + 1, "arcade_release");
  }

  private async casQuantity(
    cardId: string,
    expected: number,
    next: number,
    reason: string
  ): Promise<ClaimOutcome> {
    if (next < 0) return { ok: false, reason: "out_of_stock" };
    const card = await this.getCard(cardId);
    if (!card) return { ok: false, reason: "out_of_stock" };
    if (card.quantity !== expected) {
      return { ok: false, reason: "stale", actualQuantity: card.quantity };
    }

    const quantityInput = usesChangeFrom(API_VERSION)
      ? {
          inventoryItemId: card.inventoryItemId,
          locationId: this.locationIdCache ?? "",
          quantity: next,
          changeFromQuantity: expected,
        }
      : {
          inventoryItemId: card.inventoryItemId,
          locationId: this.locationIdCache ?? "",
          quantity: next,
          compareQuantity: expected,
        };

    try {
      const data: any = await this.gql(
        `mutation Cas($input: InventorySetQuantitiesInput!) {
           inventorySetQuantities(input: $input) {
             inventoryAdjustmentGroup { createdAt reason }
             userErrors { field message code }
           }
         }`,
        {
          input: {
            name: "available",
            reason,
            ignoreCompareQuantity: usesChangeFrom(API_VERSION) ? undefined : false,
            quantities: [quantityInput],
          },
        }
      );

      const errs = data.inventorySetQuantities?.userErrors ?? [];
      if (errs.length) {
        const stale = errs.some((e: any) =>
          ["CHANGE_FROM_QUANTITY_STALE", "COMPARE_QUANTITY_STALE"].includes(e.code) ||
          /stale|does not match/i.test(e.message ?? "")
        );
        if (stale) {
          const fresh = await this.getCard(cardId);
          return { ok: false, reason: "stale", actualQuantity: fresh?.quantity ?? null };
        }
        return { ok: false, reason: "error", detail: errs.map((e: any) => e.message).join("; ") };
      }
      return { ok: true, card: { ...card, quantity: next }, remaining: next };
    } catch (e) {
      return { ok: false, reason: "error", detail: String(e) };
    }
  }

  async markSoldOut(cardId: string): Promise<void> {
    const card = await this.getCard(cardId);
    if (!card || !card.isUnique) return; // stocked SKUs stay listed
    await this.gql(
      `mutation($input: ProductInput!) { productUpdate(input: $input) { userErrors { message } } }`,
      { input: { id: card.productId, status: "DRAFT", tags: ["sold", "arcade-sold"] } }
    );
  }

  // ---------------------------------------------------------------- orders
  /**
   * The player already paid in credits, so the order is recorded at zero and
   * carries the spin id. Fulfillment then runs through normal Shopify flow.
   */
  async createOrder(input: CreateOrderInput): Promise<CreatedOrder> {
    const data: any = await this.gql(
      `mutation CreateArcadeOrder($order: OrderCreateOrderInput!) {
         orderCreate(order: $order) {
           order { id name }
           userErrors { field message }
         }
       }`,
      {
        order: {
          email: input.customer.email,
          tags: ["arcade-win", `spin:${input.spinId}`],
          note:
            input.note ??
            `Mystery Arcade win. Spin ${input.spinId}. ${input.creditsSpent} credit(s) spent.`,
          financialStatus: "PAID",
          lineItems: [
            {
              variantId: input.card.variantId,
              quantity: 1,
              priceSet: {
                shopMoney: { amount: "0.00", currencyCode: "USD" },
              },
            },
          ],
        },
      }
    );
    const errs = data.orderCreate?.userErrors ?? [];
    if (errs.length) throw new Error(errs.map((e: any) => e.message).join("; "));
    return {
      orderId: data.orderCreate.order.id,
      orderNumber: data.orderCreate.order.name ?? null,
    };
  }
}

function tagValue(tags: string[], key: string): string | null {
  const hit = tags.find((t) => t.toLowerCase().startsWith(`${key}:`));
  return hit ? hit.slice(key.length + 1) : null;
}
