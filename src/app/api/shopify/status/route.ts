import { NextResponse } from "next/server";
import { credentialMode, getAccessToken } from "@/lib/shopify/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Connection check. Exchanges credentials for a token and reads the shop back.
 * Never returns the token or secret, only whether the handshake worked.
 */
export async function GET() {
  const mode = credentialMode();
  const shop = process.env.SHOPIFY_SHOP_DOMAIN ?? null;
  const live = process.env.SHOPIFY_MODE === "live";

  const base = {
    mode: live ? "live" : "mock",
    credentials: mode,
    shopDomain: shop,
    apiVersion: process.env.SHOPIFY_API_VERSION ?? "2026-07",
  };

  if (!live) {
    return NextResponse.json({
      ...base,
      ok: false,
      next: "Set SHOPIFY_MODE=live to use the real store.",
    });
  }
  if (!shop) {
    return NextResponse.json(
      { ...base, ok: false, next: "SHOPIFY_SHOP_DOMAIN is missing." },
      { status: 400 }
    );
  }

  try {
    const token = await getAccessToken();
    const res = await fetch(
      `https://${shop}/admin/api/${base.apiVersion}/graphql.json`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
        body: JSON.stringify({
          query: `query {
            shop { name myshopifyDomain currencyCode }
            locations(first: 5) { nodes { id name } }
          }`,
        }),
        cache: "no-store",
      }
    );
    const json = await res.json();
    if (!res.ok || json.errors) {
      return NextResponse.json(
        { ...base, ok: false, error: json.errors ?? `HTTP ${res.status}` },
        { status: 502 }
      );
    }
    return NextResponse.json({
      ...base,
      ok: true,
      tokenAcquired: true,
      shop: json.data.shop,
      locations: json.data.locations.nodes,
    });
  } catch (e) {
    return NextResponse.json({ ...base, ok: false, error: String(e) }, { status: 502 });
  }
}
