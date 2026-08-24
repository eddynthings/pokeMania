import { NextRequest, NextResponse } from "next/server";
import { getChase, listChase, setChase, toPublic, type ChasePeriod } from "@/lib/chase";
import { applyBlacklist, blockReason, loadBlacklist } from "@/lib/blacklist";
import { getProvider } from "@/lib/shopify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PERIODS: ChasePeriod[] = ["day", "week", "month"];

/**
 * `?machineId=` returns the player-safe view: the prize, never the thresholds
 * that unlock it. Without it, returns the full admin view.
 */
export async function GET(req: NextRequest) {
  const machineId = req.nextUrl.searchParams.get("machineId");
  if (machineId) {
    return NextResponse.json(toPublic(await getChase(machineId)));
  }

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().toLowerCase();
  let inventory: unknown[] = [];
  if (q) {
    try {
      const snap = await loadBlacklist();
      const all = applyBlacklist(await getProvider().listAvailable(), snap);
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
          image: c.image,
          blocked: blockReason(c, snap),
        }));
    } catch {
      /* inventory unreachable, still return the schedule */
    }
  }

  return NextResponse.json({ chase: await listChase(), inventory });
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const machineId = String(body.machineId ?? "").trim();
    if (!machineId) {
      return NextResponse.json({ error: "machineId is required" }, { status: 400 });
    }
    const period = (body.period ?? "week") as ChasePeriod;
    if (!PERIODS.includes(period)) {
      return NextResponse.json(
        { error: `period must be one of ${PERIODS.join(", ")}` },
        { status: 400 }
      );
    }
    if (body.enabled && !body.card) {
      return NextResponse.json(
        { error: "Pick a card before turning the chase on." },
        { status: 400 }
      );
    }
    const chase = await setChase({
      machineId,
      enabled: Boolean(body.enabled),
      period,
      card: body.card ?? null,
    });
    return NextResponse.json({ ok: true, chase });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
