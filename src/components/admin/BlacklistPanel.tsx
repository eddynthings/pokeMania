"use client";

import { useCallback, useEffect, useState } from "react";
import { Prohibit, MagnifyingGlass, Trash, Plus, Tag } from "@phosphor-icons/react";
import { Button, EmptyState, Panel, cx } from "@/components/ui";

interface Entry {
  cardId: string;
  cardName: string | null;
  cardValue: number | null;
  reason: string | null;
  addedAt: string;
}
interface Rule {
  id: number;
  kind: "tag" | "min_value" | "sku_prefix";
  value: string;
  reason: string | null;
  enabled: boolean;
}
interface Hit {
  id: string;
  name: string;
  set: string;
  number: string;
  priceUsd: number;
  quantity: number;
  blocked: string | null;
}
interface Payload {
  entries: Entry[];
  rules: Rule[];
  summary: {
    totalSkus: number;
    playableSkus: number;
    heldBackSkus: number;
    heldBackValueUsd: number;
  };
  inventory: Hit[];
}

const usd = (n: number) => `$${n.toFixed(2)}`;
const KIND_LABEL: Record<Rule["kind"], string> = {
  tag: "Shopify tag",
  min_value: "Value at or above",
  sku_prefix: "SKU starts with",
};

/**
 * Hold stock back from the machines without delisting it on Shopify. The usual
 * case is inventory earmarked for a convention table or the physical counter.
 */
export default function BlacklistPanel({ onChanged }: { onChanged?: () => void }) {
  const [data, setData] = useState<Payload | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ruleKind, setRuleKind] = useState<Rule["kind"]>("tag");
  const [ruleValue, setRuleValue] = useState("");

  const load = useCallback(async (search = "") => {
    try {
      const res = await fetch(
        `/api/blacklist${search ? `?q=${encodeURIComponent(search)}` : ""}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      setData(json as Payload);
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Debounced search so typing does not hammer the inventory API.
  useEffect(() => {
    const t = setTimeout(() => void load(q), 300);
    return () => clearTimeout(t);
  }, [q, load]);

  const mutate = async (method: "POST" | "DELETE", body: unknown) => {
    setBusy(true);
    try {
      const res = await fetch("/api/blacklist", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      await load(q);
      onChanged?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return (
      <Panel>
        <div className="skel h-40 w-full rounded-card" />
      </Panel>
    );
  }

  const s = data.summary;

  return (
    <Panel>
      <div className="mb-1 flex items-center gap-2.5">
        <span className="grid size-9 place-items-center rounded-full bg-accent-wash text-accent-deep">
          <Prohibit size={19} weight="duotone" />
        </span>
        <h3 className="text-lg font-bold tracking-tight">Blacklist</h3>
      </div>
      <p className="mb-4 max-w-[62ch] text-[13px] leading-relaxed text-ink-soft">
        Cards held back from the machines. They stay listed and sellable on Shopify, they just
        cannot be won. Use this for stock going to a convention or the physical counter.
      </p>

      <dl className="mb-5 grid grid-cols-3 gap-4 border-y border-hair py-3.5">
        {[
          ["Playable", String(s.playableSkus)],
          ["Held back", String(s.heldBackSkus)],
          ["Held value", usd(s.heldBackValueUsd)],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-[10px] font-bold uppercase tracking-[0.09em] text-ink-faint">{k}</dt>
            <dd className="mt-0.5 text-[15px] font-extrabold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      {err && (
        <p className="mb-3 rounded-2xl border border-accent-line bg-accent-wash px-4 py-2.5 text-[13px] text-accent-deep">
          {err}
        </p>
      )}

      {/* Search live inventory rather than making them find variant ids. */}
      <label className="mb-1.5 block text-[13px] font-semibold">Find cards to hold back</label>
      <div className="relative mb-3">
        <MagnifyingGlass
          size={16}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint"
        />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Card name, set or SKU"
          className="w-full rounded-full border border-hair bg-surface-2 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-accent"
        />
      </div>

      {q && (
        <div className="mb-5 divide-y divide-hair overflow-hidden rounded-card border border-hair">
          {data.inventory.length === 0 ? (
            <p className="px-4 py-5 text-center text-[13px] text-ink-faint">No matches.</p>
          ) : (
            data.inventory.map((c) => (
              <div key={c.id} className="flex items-center gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-semibold">{c.name}</p>
                  <p className="truncate text-[12px] text-ink-faint">
                    {c.set} · {c.number} · {usd(c.priceUsd)} · {c.quantity} in stock
                  </p>
                </div>
                {c.blocked ? (
                  <span className="shrink-0 rounded-full bg-sunk px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wide text-ink-faint">
                    held: {c.blocked}
                  </span>
                ) : (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      mutate("POST", {
                        cards: [
                          {
                            cardId: c.id,
                            cardName: c.name,
                            cardValue: c.priceUsd,
                            reason: "convention stock",
                          },
                        ],
                      })
                    }
                  >
                    <Plus size={14} weight="bold" />
                    Hold back
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Rules: hold back a whole batch by tagging it in Shopify. */}
      <h4 className="mb-1.5 mt-6 text-[13px] font-bold">Rules</h4>
      <p className="mb-3 text-[12.5px] leading-relaxed text-ink-soft">
        Hold back a whole batch at once. Tag rules read Shopify product tags, so you can tag stock
        in Shopify and it disappears from the machines immediately.
      </p>
      <div className="mb-3 flex flex-wrap gap-2">
        <select
          value={ruleKind}
          onChange={(e) => setRuleKind(e.target.value as Rule["kind"])}
          className="rounded-full border border-hair bg-surface-2 px-3.5 py-2.5 text-sm outline-none focus:border-accent"
        >
          {(Object.keys(KIND_LABEL) as Rule["kind"][]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <input
          value={ruleValue}
          onChange={(e) => setRuleValue(e.target.value)}
          placeholder={ruleKind === "min_value" ? "250" : "convention"}
          className="min-w-[160px] flex-1 rounded-full border border-hair bg-surface-2 px-4 py-2.5 text-sm outline-none focus:border-accent"
        />
        <Button
          variant="primary"
          disabled={busy || !ruleValue.trim()}
          onClick={() => {
            void mutate("POST", { rule: { kind: ruleKind, value: ruleValue.trim() } });
            setRuleValue("");
          }}
        >
          Add rule
        </Button>
      </div>

      {data.rules.length > 0 && (
        <ul className="mb-5 space-y-1.5">
          {data.rules.map((r) => (
            <li
              key={r.id}
              className="flex items-center gap-2.5 rounded-full border border-hair bg-surface-2 py-2 pl-3.5 pr-2"
            >
              <Tag size={14} weight="duotone" className="shrink-0 text-ink-faint" />
              <span className="min-w-0 flex-1 truncate text-[13px]">
                <strong className="font-semibold">{KIND_LABEL[r.kind]}</strong>{" "}
                <span className="text-ink-soft">{r.value}</span>
              </span>
              <button
                disabled={busy}
                onClick={() => void mutate("DELETE", { ruleId: r.id })}
                className="shrink-0 rounded-full p-1.5 text-ink-faint hover:bg-sunk hover:text-accent-deep"
                aria-label="Remove rule"
              >
                <Trash size={14} weight="bold" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <h4 className="mb-2 mt-6 text-[13px] font-bold">
        Held back individually ({data.entries.length})
      </h4>
      {data.entries.length === 0 ? (
        <EmptyState
          art={<Prohibit size={38} weight="duotone" />}
          title="Nothing held back yet"
          body="Search above to pull specific cards out of the machines, or add a tag rule."
        />
      ) : (
        <ul className="divide-y divide-hair overflow-hidden rounded-card border border-hair">
          {data.entries.map((e) => (
            <li key={e.cardId} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-semibold">
                  {e.cardName ?? e.cardId}
                </p>
                <p className="truncate text-[12px] text-ink-faint">
                  {e.cardValue != null ? usd(e.cardValue) : "value unknown"}
                  {e.reason ? ` · ${e.reason}` : ""}
                </p>
              </div>
              <button
                disabled={busy}
                onClick={() => void mutate("DELETE", { cardIds: [e.cardId] })}
                className={cx(
                  "shrink-0 rounded-full p-2 text-ink-faint",
                  "hover:bg-sunk hover:text-accent-deep"
                )}
                aria-label={`Return ${e.cardName ?? e.cardId} to the machines`}
              >
                <Trash size={15} weight="bold" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
