/**
 * Admin API credentials.
 *
 * Two supported paths, in priority order:
 *
 *  1. SHOPIFY_ADMIN_TOKEN (shpat_...) is used verbatim. Custom-app tokens do
 *     not expire.
 *  2. SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET use the client credentials
 *     grant, which Shopify provides for server-side integrations acting on
 *     stores in your own organization. No merchant redirect, no tunnel.
 *     The token is valid ~24h, so it is cached and refreshed on demand.
 *
 * A client ID/secret pair is NOT itself an API credential. It has to be
 * exchanged first, which is what this module does.
 */

interface CachedToken {
  token: string;
  /** Epoch ms. Refreshed early so an in-flight request never expires. */
  expiresAt: number;
}

const REFRESH_MARGIN_MS = 5 * 60_000;
let cache: CachedToken | null = null;
let inFlight: Promise<string> | null = null;

export function shopDomain(): string {
  const shop = process.env.SHOPIFY_SHOP_DOMAIN;
  if (!shop) {
    throw new Error(
      "SHOPIFY_SHOP_DOMAIN is required (for example my-store.myshopify.com)"
    );
  }
  return shop.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

async function exchangeClientCredentials(): Promise<CachedToken> {
  const clientId = process.env.SHOPIFY_CLIENT_ID;
  const clientSecret = process.env.SHOPIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error(
      "Set SHOPIFY_ADMIN_TOKEN, or SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET"
    );
  }

  const res = await fetch(`https://${shopDomain()}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "client_credentials",
    }),
    cache: "no-store",
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(
      `Shopify token exchange failed (${res.status}). ` +
        `Check the shop domain, and that the app is installed on this store. ${text.slice(0, 200)}`
    );
  }

  let body: { access_token?: string; expires_in?: number };
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`Shopify token endpoint returned non-JSON: ${text.slice(0, 200)}`);
  }
  if (!body.access_token) {
    throw new Error(`Shopify token exchange returned no access_token: ${text.slice(0, 200)}`);
  }

  const ttl = (body.expires_in ?? 86399) * 1000;
  return { token: body.access_token, expiresAt: Date.now() + ttl };
}

/** Cached, auto-refreshing Admin API token. Concurrent callers share one fetch. */
export async function getAccessToken(): Promise<string> {
  const staticToken = process.env.SHOPIFY_ADMIN_TOKEN;
  if (staticToken) return staticToken;

  if (cache && Date.now() < cache.expiresAt - REFRESH_MARGIN_MS) {
    return cache.token;
  }
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      cache = await exchangeClientCredentials();
      return cache.token;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

export function __clearTokenCache() {
  cache = null;
  inFlight = null;
}

/** Diagnostics for the setup endpoint. Never returns the secret itself. */
export function credentialMode(): "static-token" | "client-credentials" | "missing" {
  if (process.env.SHOPIFY_ADMIN_TOKEN) return "static-token";
  if (process.env.SHOPIFY_CLIENT_ID && process.env.SHOPIFY_CLIENT_SECRET) {
    return "client-credentials";
  }
  return "missing";
}
