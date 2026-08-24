import { NextRequest, NextResponse } from "next/server";
import {
  addCards,
  addRule,
  applyBlacklist,
  blockReason,
  listEntries,
  listRules,
  loadBlacklist,
  removeCards,
  removeRule,
  type RuleKind,
} from "@/lib/blacklist";
import { getProvider } from "@/lib/shopify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RULE_KINDS: RuleKind[] = ["tag", "min_value", "sku_prefix"];

/**
 * Merchant view of the blacklist, including a searchable picker over live
 * inventory so cards can be held back without hunting for variant ids.
 */
export async function GET(req: NextRequest) {
  try {
    const q = (req.nextUrl.searchParams.get("q") ?? "").trim().toLowerCase();
    const [entries, rules, snap] = await Promise.all([
      listEntries(),
      listRules(),
      loadBlacklist(),
    ]);

    let inventory: unknown[] = [];
    let summary = { totalSkus: 0, heldBackSkus: 0, playableSkus: 0, heldBackValueUsd: 0 };

    try {
      const all = await getProvider().listAvailable();
      const playable = applyBlacklist(all, snap);
      summary = {
        totalSkus: all.length,
        playableSkus: playable.length,
        heldBackSkus: all.length - playable.length,
        heldBackValueUsd:
          Math.round(
            all
              .filter((c) => blockReason(c, snap) !== null)
              .reduce((s, c) => s + c.priceUsd * Math.max(0, c.quantity), 0) * 100
          ) / 100,
      };
      // Only return matches when searching, so the payload stays small.
      if (q) {
        inventory = all
          .filter(
            (c) =>
              c.name.toLowerCase().includes(q) ||
              c.setName.toLowerCase().includes(q) ||
              (c.sku ?? "").toLowerCase().includes(q)
          )
          .slice(0, 40)
          .map((c) => ({
            id: c.id,
            name: c.name,
            set: c.setName,
            number: c.number,
            priceUsd: c.priceUsd,
            quantity: c.quantity,
            blocked: blockReason(c, snap),
          }));
      }
    } catch {
      // Inventory unreachable (misconfigured live mode). Still show the list.
    }

    return NextResponse.json({ entries, rules, summary, inventory });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

/** Add cards, or add a rule. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    if (body.rule) {
      const kind = body.rule.kind as RuleKind;
      if (!RULE_KINDS.includes(kind)) {
        return NextResponse.json(
          { error: `rule.kind must be one of ${RULE_KINDS.join(", ")}` },
          { status: 400 }
        );
      }
      if (!String(body.rule.value ?? "").trim()) {
        return NextResponse.json({ error: "rule.value is required" }, { status: 400 });
      }
      const rule = await addRule({
        kind,
        value: String(body.rule.value).trim(),
        reason: body.rule.reason,
      });
      return NextResponse.json({ ok: true, rule });
    }

    const cards = Array.isArray(body.cards) ? body.cards : [];
    if (!cards.length) {
      return NextResponse.json({ error: "cards[] or rule required" }, { status: 400 });
    }
    const n = await addCards(cards, body.addedBy ?? "admin");
    return NextResponse.json({ ok: true, added: n });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

/** Remove cards, or remove a rule. */
export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    if (body.ruleId != null) {
      const ok = await removeRule(Number(body.ruleId));
      return NextResponse.json({ ok, removedRule: body.ruleId });
    }
    const ids = Array.isArray(body.cardIds) ? body.cardIds.map(String) : [];
    if (!ids.length) {
      return NextResponse.json({ error: "cardIds[] or ruleId required" }, { status: 400 });
    }
    const n = await removeCards(ids);
    return NextResponse.json({ ok: true, removed: n });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
