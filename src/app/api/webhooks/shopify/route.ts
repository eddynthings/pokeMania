import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Shopify webhooks.
 *
 * These do NOT guard the race (inventory compare-and-swap does that). They give
 * us a fast signal that a card just sold on the storefront so in-flight spins
 * stop rolling onto it, plus a reconciliation trail.
 */
function verify(raw: string, hmacHeader: string | null): boolean {
  const secret = process.env.SHOPIFY_WEBHOOK_SECRET;
  if (!secret) return process.env.SHOPIFY_MODE !== "live"; // mock mode: allow
  if (!hmacHeader) return false;
  const digest = createHmac("sha256", secret).update(raw, "utf8").digest("base64");
  const a = Buffer.from(digest);
  const b = Buffer.from(hmacHeader);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verify(raw, req.headers.get("x-shopify-hmac-sha256"))) {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }

  const topic = req.headers.get("x-shopify-topic") ?? "";
  let payload: any;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const db = await getDb();

  if (topic.startsWith("orders/")) {
    // Ignore our own arcade orders; they are not competition.
    const tags: string = payload.tags ?? "";
    if (tags.includes("arcade-win")) {
      return NextResponse.json({ ok: true, ignored: "arcade order" });
    }
    for (const li of payload.line_items ?? []) {
      const variantGid = li.admin_graphql_api_id ?? `gid://shopify/ProductVariant/${li.variant_id}`;
      await db.query(
        `INSERT INTO external_sales (card_id, order_id) VALUES ($1,$2)`,
        [variantGid, String(payload.id ?? "")]
      );
    }
    return NextResponse.json({ ok: true, recorded: (payload.line_items ?? []).length });
  }

  if (topic.startsWith("inventory_levels/")) {
    if (Number(payload.available ?? 1) <= 0) {
      await db.query(`INSERT INTO external_sales (card_id, order_id) VALUES ($1,$2)`, [
        payload.inventory_item_id ? String(payload.inventory_item_id) : "unknown",
        null,
      ]);
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: true, ignored: topic });
}
