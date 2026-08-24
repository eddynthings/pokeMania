import type { InventoryProvider } from "./types";
import { MockShopifyProvider } from "./mock";
import { LiveShopifyProvider } from "./live";

// Next.js hot-reload re-evaluates modules. Without this the in-memory mock
// store would reset to full stock on every edit, which makes a demo lie.
const GLOBAL_KEY = Symbol.for("mystery-arcade.inventory-provider");
type GlobalWithProvider = typeof globalThis & {
  [GLOBAL_KEY]?: InventoryProvider;
};
const g = globalThis as GlobalWithProvider;

let cached: InventoryProvider | null = g[GLOBAL_KEY] ?? null;

/**
 * SHOPIFY_MODE=live switches to the real Admin API. Anything else (including
 * unset) uses the mock so the app runs with no credentials.
 */
export function getProvider(): InventoryProvider {
  if (cached) return cached;
  cached =
    process.env.SHOPIFY_MODE === "live"
      ? new LiveShopifyProvider()
      : new MockShopifyProvider();
  g[GLOBAL_KEY] = cached;
  return cached;
}

export function __resetProvider() {
  cached = null;
  delete g[GLOBAL_KEY];
}

export type { InventoryProvider };
export * from "./types";
