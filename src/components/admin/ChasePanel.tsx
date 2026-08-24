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
}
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
