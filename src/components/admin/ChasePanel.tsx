"use client";

import { useCallback, useEffect, useState } from "react";
import { Crown, MagnifyingGlass, X } from "@phosphor-icons/react";
import { Button, Panel, cx } from "@/components/ui";
import { MACHINES } from "@/lib/machines";

type Period = "day" | "week" | "month";

interface Chase {
  machineId: string;
  enabled: boolean;
  cardId: string | null;
  cardName: string | null;
  cardImage: string | null;
  cardValue: number | null;
  cardSet: string | null;
  period: Period;
  endsAt: string | null;
  claimedAt: string | null;
  coverageMultiple: number;
  fundSharePct: number;
  showProgress: boolean;
  fundUsd: number;
  seedUsd: number;
  fundTargetUsd: number;
  fundProgressPct: number;
  autoEnabled: boolean;
  minAgePct: number;
  autoCeilingPct: number;
  minRevenueGoalUsd: number;
  autoValueBias: number;
  rarityWeights: Record<string, number>;
}

const RARITY_BANDS = ["common", "uncommon", "rare", "holo", "ultra", "secret", "promo"] as const;
const DEFAULT_WEIGHTS: Record<string, number> = {
  common: 1, uncommon: 1, rare: 0.9, holo: 0.7, ultra: 0.4, secret: 0.2, promo: 0.6,
};
interface Hit {
  id: string;
  name: string;
  set: string;
  number: string;
  priceUsd: number;
  quantity: number;
  image: string;
}

const PERIODS: { id: Period; label: string }[] = [
  { id: "day", label: "Of the day" },
  { id: "week", label: "Of the week" },
  { id: "month", label: "Of the month" },
];

const usd = (n: number) => `$${n.toFixed(2)}`;

/**
 * Schedule the featured card for a machine.
 *
 * The card is set aside from ordinary pulls and funded from the rare pool, so
 * it only comes out once the matrix can cover a card of its value. Players see
 * the prize on the machine page and never the numbers behind it.
 */
export default function ChasePanel() {
  const [rows, setRows] = useState<Chase[]>([]);
  const [machineId, setMachineId] = useState(MACHINES[0]?.id ?? "flex");
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [picked, setPicked] = useState<Hit | null>(null);
  const [period, setPeriod] = useState<Period>("week");
  const [enabled, setEnabled] = useState(false);
  const [coverage, setCoverage] = useState(2);
  const [sharePct, setSharePct] = useState(10);
  const [showProgress, setShowProgress] = useState(false);
  const [seed, setSeed] = useState(0);
  const [autoEnabled, setAutoEnabled] = useState(true);
  const [minAge, setMinAge] = useState(60);
  const [autoCeiling, setAutoCeiling] = useState(50);
  const [minGoal, setMinGoal] = useState(500);
  const [valueBias, setValueBias] = useState(1.5);
  const [weights, setWeights] = useState<Record<string, number>>({ ...DEFAULT_WEIGHTS });
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [err, setErr] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async (search = "") => {
    const res = await fetch(
      `/api/chase${search ? `?q=${encodeURIComponent(search)}` : ""}`,
      { cache: "no-store" }
    );
    const json = await res.json();
    setRows(json.chase ?? []);
    setHits(json.inventory ?? []);
    setLoaded(true);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const t = setTimeout(() => void load(q), 300);
    return () => clearTimeout(t);
  }, [q, load]);

  // Adopt whatever is already scheduled for the selected machine.
  useEffect(() => {
    const cur = rows.find((r) => r.machineId === machineId);
    setEnabled(Boolean(cur?.enabled));
    setPeriod(cur?.period ?? "week");
    setCoverage(cur?.coverageMultiple ?? 2);
    setSharePct(cur?.fundSharePct ?? 10);
    setShowProgress(Boolean(cur?.showProgress));
    setSeed(cur?.seedUsd ?? 0);
    setAutoEnabled(cur?.autoEnabled ?? true);
    setMinAge(cur?.minAgePct ?? 60);
    setAutoCeiling(cur?.autoCeilingPct ?? 50);
    setMinGoal(cur?.minRevenueGoalUsd ?? 500);
    setValueBias(cur?.autoValueBias ?? 1.5);
    setWeights({ ...DEFAULT_WEIGHTS, ...(cur?.rarityWeights ?? {}) });
    setPicked(
      cur?.cardId
        ? {
            id: cur.cardId,
            name: cur.cardName ?? "",
            set: cur.cardSet ?? "",
            number: "",
            priceUsd: cur.cardValue ?? 0,
            quantity: 1,
            image: cur.cardImage ?? "",
          }
        : null
    );
  }, [machineId, rows]);

  const save = async () => {
    setState("saving");
    setErr(null);
    try {
      const res = await fetch("/api/chase", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          machineId,
          enabled,
          period,
          coverageMultiple: coverage,
          fundSharePct: sharePct,
          showProgress,
          seedUsd: seed,
          autoEnabled,
          minAgePct: minAge,
          autoCeilingPct: autoCeiling,
          minRevenueGoalUsd: minGoal,
          autoValueBias: valueBias,
          rarityWeights: weights,
          card: picked
            ? {
                id: picked.id,
                name: picked.name,
                image: picked.image,
                value: picked.priceUsd,
                set: picked.set,
              }
            : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `Save failed with ${res.status}`);
      await load(q);
      setState("saved");
      setTimeout(() => setState("idle"), 1800);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setState("error");
    }
  };

  if (!loaded) {
    return (
      <Panel>
        <div className="skel h-56 w-full rounded-card" />
      </Panel>
    );
  }

  const current = rows.find((r) => r.machineId === machineId);

  return (
    <Panel>
      <div className="mb-1 flex items-center gap-2.5">
        <span className="grid size-9 place-items-center rounded-full bg-[#fdf7ec] text-[#a9741f]">
          <Crown size={19} weight="duotone" />
        </span>
        <h3 className="text-lg font-bold tracking-tight">Chase card</h3>
      </div>
      <p className="mb-5 max-w-[62ch] text-[13px] leading-relaxed text-ink-soft">
        Feature one card on a machine. It is held out of ordinary pulls and paid for from the rare
        pool, so it only appears once the matrix can fund a card of its value. Players see the
        prize on the machine page, never the numbers that unlock it.
      </p>

      {/* Toggle at the top: this is the switch that turns the whole thing on. */}
      <label className="mb-5 flex cursor-pointer items-center justify-between gap-4 rounded-card border border-hair bg-surface-2 px-4 py-3.5">
        <span>
          <span className="block text-[14px] font-bold">Run a chase card on this machine</span>
          <span className="mt-0.5 block text-[12.5px] text-ink-soft">
            Off means the machine pulls normally with nothing featured.
          </span>
        </span>
        <span className="relative inline-flex shrink-0">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.currentTarget.checked)}
            className="peer sr-only"
          />
          <span className="h-6 w-11 rounded-full bg-hair-strong transition-colors peer-checked:bg-accent" />
          <span className="absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-lift1 transition-transform peer-checked:translate-x-5" />
        </span>
      </label>

      {/* Fallback churn. Runs whenever nothing is scheduled. */}
      <label className="mb-5 flex cursor-pointer items-center justify-between gap-4 rounded-card border border-hair bg-surface-2 px-4 py-3.5">
        <span>
          <span className="block text-[14px] font-bold">
            Keep churning stock when nothing is scheduled
          </span>
          <span className="mt-0.5 block text-[12.5px] leading-relaxed text-ink-soft">
            With no chase card set, the jar keeps filling and releases the best card it can
            afford at your profit target. Inventory moves on its own, day and night.
          </span>
        </span>
        <span className="relative inline-flex shrink-0">
          <input
            type="checkbox"
            checked={autoEnabled}
            onChange={(e) => setAutoEnabled(e.currentTarget.checked)}
            className="peer sr-only"
          />
          <span className="h-6 w-11 rounded-full bg-hair-strong transition-colors peer-checked:bg-accent" />
          <span className="absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-lift1 transition-transform peer-checked:translate-x-5" />
        </span>
      </label>

      {/* How auto churn decides what to feature. */}
      {autoEnabled && (
        <div className="mb-5 rounded-card border border-hair bg-surface-2 p-4">
          <p className="text-[13px] font-bold">What auto churn may feature</p>
          <p className="mt-0.5 mb-3.5 text-[12.5px] leading-relaxed text-ink-soft">
            Price alone would surface your single best card every time. The ceiling ties what
            can appear to how much you are actually taking, and the weights let depth of stock
            and printed rarity decide rather than dollars alone.
          </p>

          <div className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-semibold text-ink-soft">
              Ceiling, share of revenue
            </span>
            <input
              type="number"
              min={1}
              max={100}
              step={5}
              value={autoCeiling}
              onChange={(e) => setAutoCeiling(Number(e.currentTarget.value))}
              className="w-full rounded-full border border-hair bg-surface px-3.5 py-2 text-sm outline-none focus:border-accent"
            />
            <span className="mt-1 block text-[11px] leading-relaxed text-ink-faint">
              Percent. Take $2,000 in the window at 50 and nothing above $1,000 is featured.
            </span>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-semibold text-ink-soft">
              Cold start goal
            </span>
            <input
              type="number"
              min={0}
              step={50}
              value={minGoal}
              onChange={(e) => setMinGoal(Number(e.currentTarget.value))}
              className="w-full rounded-full border border-hair bg-surface px-3.5 py-2 text-sm outline-none focus:border-accent"
            />
            <span className="mt-1 block text-[11px] leading-relaxed text-ink-faint">
              The ceiling never drops below this revenue figure, so a lull still shows a card
              worth chasing.
            </span>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-semibold text-ink-soft">
              Headline bias
            </span>
            <input
              type="number"
              min={0}
              max={4}
              step={0.5}
              value={valueBias}
              onChange={(e) => setValueBias(Number(e.currentTarget.value))}
              className="w-full rounded-full border border-hair bg-surface px-3.5 py-2 text-sm outline-none focus:border-accent"
            />
            <span className="mt-1 block text-[11px] leading-relaxed text-ink-faint">
              Pulls the pick toward the top of the band. 0 lets stock depth decide alone, which
              tends to feature cheap commons.
            </span>
          </label>
          </div>

          <p className="mb-2 mt-4 text-[11.5px] font-semibold text-ink-soft">
            Rarity weights, higher shows up more
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {RARITY_BANDS.map((b) => (
              <label key={b} className="block">
                <span className="mb-1 block text-[11px] capitalize text-ink-faint">{b}</span>
                <input
                  type="number"
                  min={0}
                  max={5}
                  step={0.1}
                  value={weights[b] ?? 0}
                  onChange={(e) =>
                    setWeights({ ...weights, [b]: Number(e.currentTarget.value) })
                  }
                  className="w-full rounded-full border border-hair bg-surface px-3 py-1.5 text-[13px] outline-none focus:border-accent"
                />
              </label>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
            A card's chance is its stock count times its rarity weight, so ten copies of a
            common beat one copy of a secret rare unless you say otherwise.
          </p>
        </div>
      )}

      <label className="mb-1.5 block text-[13px] font-semibold">Machine</label>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {MACHINES.map((m) => {
          const row = rows.find((r) => r.machineId === m.id);
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMachineId(m.id)}
              className={cx(
                "rounded-full border px-3.5 py-2 text-[13px] font-semibold transition-colors",
                m.id === machineId
                  ? "border-transparent bg-ink text-white"
                  : "border-hair bg-surface text-ink-soft hover:border-hair-strong"
              )}
            >
              {m.name}
              {row?.enabled && m.id !== machineId && (
                <span className="ml-1.5 inline-block size-1.5 rounded-full bg-accent align-middle" />
              )}
            </button>
          );
        })}
      </div>

      <label className="mb-1.5 block text-[13px] font-semibold">Runs for</label>
      <div className="mb-5 flex flex-wrap gap-1.5">
        {PERIODS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPeriod(p.id)}
            className={cx(
              "rounded-full border px-3.5 py-2 text-[13px] font-semibold transition-colors",
              p.id === period
                ? "border-accent bg-accent-wash text-accent-deep"
                : "border-hair bg-surface text-ink-soft hover:border-hair-strong"
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      <label className="mb-1.5 block text-[13px] font-semibold">Featured card</label>
      {picked ? (
        <div className="mb-4 flex items-center gap-3.5 rounded-card border border-hair bg-surface-2 p-3">
          {picked.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={picked.image} alt={picked.name} className="w-14 rounded-lg shadow-lift1" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-bold">{picked.name}</p>
            <p className="truncate text-[12.5px] text-ink-faint">
              {picked.set} · {usd(picked.priceUsd)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPicked(null)}
            aria-label="Clear featured card"
            className="shrink-0 rounded-full p-2 text-ink-faint hover:bg-sunk hover:text-accent-deep"
          >
            <X size={15} weight="bold" />
          </button>
        </div>
      ) : (
        <>
          <div className="relative mb-3">
            <MagnifyingGlass
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint"
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search your inventory"
              className="w-full rounded-full border border-hair bg-surface-2 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-accent"
            />
          </div>
          {q && (
            <div className="mb-4 max-h-72 divide-y divide-hair overflow-y-auto rounded-card border border-hair">
              {hits.length === 0 ? (
                <p className="px-4 py-5 text-center text-[13px] text-ink-faint">No matches.</p>
              ) : (
                hits.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setPicked(c);
                      setQ("");
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-sunk"
                  >
                    {c.image && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.image} alt="" className="w-8 rounded shadow-lift1" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold">{c.name}</span>
                      <span className="block truncate text-[12px] text-ink-faint">
                        {c.set} · {usd(c.priceUsd)} · {c.quantity} in stock
                      </span>
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </>
      )}

      {/* Funding. The jar is this card's own escrow, carved out of each spin. */}
      <div className="mb-5 rounded-card border border-hair bg-surface-2 p-4">
        <p className="text-[13px] font-bold">Funding</p>
        <p className="mt-0.5 mb-3.5 text-[12.5px] leading-relaxed text-ink-soft">
          A slice of every spin on this machine goes into the card's own jar. It only becomes
          winnable once the jar holds full market value times the multiple below. Default is 2,
          enough to buy the card twice over.
        </p>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-semibold text-ink-soft">
              Profit target
            </span>
            <input
              type="number"
              min={1}
              step={0.5}
              value={coverage}
              onChange={(e) => setCoverage(Number(e.currentTarget.value))}
              className="w-full rounded-full border border-hair bg-surface px-3.5 py-2 text-sm outline-none focus:border-accent"
            />
            <span className="mt-1 block text-[11px] text-ink-faint">
              times market value
            </span>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-semibold text-ink-soft">
              Share of each spin
            </span>
            <input
              type="number"
              min={0}
              max={90}
              step={1}
              value={sharePct}
              onChange={(e) => setSharePct(Number(e.currentTarget.value))}
              className="w-full rounded-full border border-hair bg-surface px-3.5 py-2 text-sm outline-none focus:border-accent"
            />
            <span className="mt-1 block text-[11px] text-ink-faint">
              percent into the jar
            </span>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-semibold text-ink-soft">
              Opening balance
            </span>
            <input
              type="number"
              min={0}
              step={10}
              value={seed}
              onChange={(e) => setSeed(Number(e.currentTarget.value))}
              className="w-full rounded-full border border-hair bg-surface px-3.5 py-2 text-sm outline-none focus:border-accent"
            />
            <span className="mt-1 block text-[11px] text-ink-faint">
              seed so the bar is not at zero
            </span>
          </label>
        </div>

        {picked && coverage >= 1 && (
          <p className="mt-3 text-[12.5px] text-ink-soft">
            Jar target <strong className="text-ink">{usd(picked.priceUsd * coverage)}</strong>
            {sharePct > 0 && (
              <>
                {" "}· about{" "}
                <strong className="text-ink">
                  {Math.ceil((picked.priceUsd * coverage - seed) / Math.max(0.01, 4 * (sharePct / 100))).toLocaleString()}
                </strong>{" "}
                spins at $4 a play
              </>
            )}
            {current && current.cardId === picked.id && (
              <>
                {" "}· currently{" "}
                <strong className="text-ink">{usd(current.fundUsd + current.seedUsd)}</strong> in the jar
              </>
            )}
          </p>
        )}

        <label className="mt-4 block">
          <span className="mb-1 block text-[11.5px] font-semibold text-ink-soft">
            Hold back until this much of the period has passed
          </span>
          <input
            type="number"
            min={0}
            max={95}
            step={5}
            value={minAge}
            onChange={(e) => setMinAge(Number(e.currentTarget.value))}
            className="w-full max-w-[160px] rounded-full border border-hair bg-surface px-3.5 py-2 text-sm outline-none focus:border-accent"
          />
          <span className="mt-1 block text-[11px] leading-relaxed text-ink-faint">
            Percent. At high volume the jar fills in minutes, so a weekly card would be claimed
            almost immediately. This keeps it alive. Players are never told the number.
          </span>
        </label>

        <label className="mt-4 flex cursor-pointer items-center justify-between gap-4">
          <span>
            <span className="block text-[13px] font-semibold">Show a progress bar to players</span>
            <span className="mt-0.5 block text-[12px] text-ink-soft">
              Off by default. On means players see how full the jar is.
            </span>
          </span>
          <span className="relative inline-flex shrink-0">
            <input
              type="checkbox"
              checked={showProgress}
              onChange={(e) => setShowProgress(e.currentTarget.checked)}
              className="peer sr-only"
            />
            <span className="h-6 w-11 rounded-full bg-hair-strong transition-colors peer-checked:bg-accent" />
            <span className="absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-lift1 transition-transform peer-checked:translate-x-5" />
          </span>
        </label>
      </div>

      {current?.claimedAt && (
        <p className="mb-4 rounded-2xl bg-good-wash px-4 py-2.5 text-[13px] text-good">
          Already claimed on {new Date(current.claimedAt).toLocaleString()}. Saving again starts a
          fresh run.
        </p>
      )}
      {err && (
        <p className="mb-4 rounded-2xl border border-accent-line bg-accent-wash px-4 py-2.5 text-[13px] text-accent-deep">
          {err}
        </p>
      )}

      <div className="flex items-center justify-end gap-3 border-t border-hair pt-4">
        {state === "saved" && <span className="text-[13px] font-semibold text-good">Saved</span>}
        <Button variant="primary" onClick={save} disabled={state === "saving"}>
          {state === "saving" ? "Saving" : "Save chase card"}
        </Button>
      </div>
    </Panel>
  );
}
