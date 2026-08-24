import { NextRequest, NextResponse } from "next/server";
import { getConfig, getState } from "@/lib/matrix/engine";
import {
  ensureAutoTarget,
  fundProgressPct,
  fundTarget,
  getChase,
  listChase,
  setChase,
  toPublic,
  type ChasePeriod,
} from "@/lib/chase";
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
    // Seed a target if there is not one yet, so a brand new machine still shows
    // something to play for rather than an empty banner.
    try {
      const snap = await loadBlacklist();
      const pool = applyBlacklist(await getProvider().listAvailable(), snap);
      const cfg = await getConfig();
      const st = await getState(cfg);
      await ensureAutoTarget(machineId, pool, st.revenueUsd, cfg.bulkBandUsd);
    } catch {
      /* inventory unreachable: fall through to whatever is stored */
    }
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

  // Admin view carries the jar figures; the player view never does.
  const chase = (await listChase()).map((c) => ({
    ...c,
    fundTargetUsd: fundTarget(c),
    fundProgressPct: fundProgressPct(c),
  }));
  return NextResponse.json({ chase, inventory });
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
    const cov = Number(body.coverageMultiple ?? 2);
    if (!(cov >= 1)) {
      return NextResponse.json(
        { error: "Coverage must be at least 1, otherwise the card is given away below cost." },
        { status: 400 }
      );
    }
    const share = Number(body.fundSharePct ?? 10);
    if (share < 0 || share > 90) {
      return NextResponse.json(
        { error: "Fund share must be between 0 and 90 percent of each spin." },
        { status: 400 }
      );
    }
    const minAge = Number(body.minAgePct ?? 60);
    if (minAge < 0 || minAge > 95) {
      return NextResponse.json(
        { error: "Minimum age must be between 0 and 95 percent of the period." },
        { status: 400 }
      );
    }
    const chase = await setChase({
      machineId,
      enabled: Boolean(body.enabled),
      autoEnabled: body.autoEnabled === undefined ? true : Boolean(body.autoEnabled),
      minAgePct: minAge,
      autoCeilingPct: Number(body.autoCeilingPct ?? 50),
      minRevenueGoalUsd: Math.max(0, Number(body.minRevenueGoalUsd ?? 500)),
      autoValueBias: Math.max(0, Number(body.autoValueBias ?? 1.5)),
      rarityWeights: body.rarityWeights,
      period,
      coverageMultiple: cov,
      fundSharePct: share,
      showProgress: Boolean(body.showProgress),
      seedUsd: Math.max(0, Number(body.seedUsd ?? 0)),
      card: body.card ?? null,
    });
    return NextResponse.json({ ok: true, chase });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
