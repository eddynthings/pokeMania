"use client";

import { useCallback, useEffect, useState } from "react";
import { Gauge, Plus, Trash } from "@phosphor-icons/react";
import { Button, Panel } from "@/components/ui";
import type { MatrixConfig, MatrixTier } from "@/lib/matrix/engine";
import { Field, INPUT_BASE, NumberInput, SaveButton, SectionHeader, ToggleRow } from "./Fields";

/**
 * Release matrix editor.
 *
 * This section deliberately does not use the settings file. The matrix is
 * economics, it lives in the DB next to the revenue events, and it is read and
 * written through the existing GET and PATCH /api/matrix endpoints.
 */

/** Only the fields this panel owns. The engine keeps the rest untouched. */
type MatrixDraft = Pick<
  MatrixConfig,
  | "windowMinutes"
  | "ladder"
  | "bulkBandUsd"
  | "premiumAttemptRate"
  | "coverageMultiplier"
  | "jackpotEnabled"
  | "jackpotSharePct"
>;

function toDraft(c: MatrixConfig): MatrixDraft {
  return {
    windowMinutes: c.windowMinutes,
    ladder: Array.isArray(c.ladder) ? c.ladder.map((t) => ({ ...t })) : [],
    bulkBandUsd: c.bulkBandUsd,
    premiumAttemptRate: c.premiumAttemptRate,
    coverageMultiplier: c.coverageMultiplier,
    jackpotEnabled: Boolean(c.jackpotEnabled),
    jackpotSharePct: c.jackpotSharePct,
  };
}

/** Blank fields read as zero rather than NaN, which would poison the PATCH. */
function num(value: string): number {
  if (value.trim() === "") return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

const usd = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

function LadderSkeleton() {
  return (
    <div className="grid gap-2.5">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="skel h-11 rounded-2xl" />
      ))}
    </div>
  );
}

export default function MatrixPanel({ onSaved }: { onSaved?: () => void } = {}) {
  const [draft, setDraft] = useState<MatrixDraft | null>(null);
  const [saved, setSaved] = useState<MatrixDraft | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/matrix", { cache: "no-store" });
        if (!res.ok) throw new Error(`Matrix request failed with ${res.status}`);
        const body = (await res.json()) as { state: { config: MatrixConfig } };
        if (!alive) return;
        const d = toDraft(body.state.config);
        setDraft(d);
        setSaved(d);
      } catch (e) {
        if (alive) setLoadError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const save = useCallback(async () => {
    if (!draft) return;
    const res = await fetch("/api/matrix", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    });
    const body = (await res.json()) as {
      config?: MatrixConfig;
      error?: string;
      errors?: { field: string; message: string; suggestion?: number | string }[];
    };
    if (!res.ok) {
      // The guard refuses loss making settings. Say which dial and what to use.
      if (body.errors?.length) {
        throw new Error(
          body.errors
            .map(
              (e) =>
                `${e.message}${e.suggestion !== undefined ? ` Try ${e.suggestion}.` : ""}`
            )
            .join(" ")
        );
      }
      throw new Error(body.error ?? `Save failed with ${res.status}`);
    }
    if (body.config) {
      const d = toDraft(body.config);
      setDraft(d);
      setSaved(d);
    }
    // Advice above the panel must re-evaluate against the config just saved.
    onSaved?.();
  }, [draft, onSaved]);

  const header = (
    <SectionHeader
      icon={<Gauge size={19} weight="duotone" />}
      title="Release matrix"
      blurb="Pooled revenue in a rolling window decides the highest card value the machines may release. Saved to the matrix API, not the settings file."
    />
  );

  if (loadError) {
    return (
      <Panel>
        {header}
        <p className="rounded-2xl border border-accent-line bg-accent-wash px-4 py-3 text-[13.5px] font-semibold text-accent-deep">
          Could not load the matrix config: {loadError}
        </p>
      </Panel>
    );
  }

  if (!draft || !saved) {
    return (
      <Panel>
        {header}
        <LadderSkeleton />
      </Panel>
    );
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const patchLadder = (index: number, part: Partial<MatrixTier>) =>
    setDraft({
      ...draft,
      ladder: draft.ladder.map((t, i) => (i === index ? { ...t, ...part } : t)),
    });

  const addRung = () => {
    const last = draft.ladder[draft.ladder.length - 1];
    setDraft({
      ...draft,
      ladder: [
        ...draft.ladder,
        {
          minRevenueUsd: last ? Math.round(last.minRevenueUsd * 2 || 250) : 0,
          maxCardValueUsd: last ? Math.round(last.maxCardValueUsd * 2 || 10) : 5,
        },
      ],
    });
  };

  const outOfOrder = draft.ladder.some(
    (t, i) => i > 0 && t.minRevenueUsd <= draft.ladder[i - 1].minRevenueUsd
  );

  return (
    <Panel>
      {header}

      <Field
        label="Revenue ladder"
        hint="Ascending by revenue. The first rung should start at zero, otherwise a cold store can release nothing at all."
      >
        <div className="overflow-x-auto">
          <div className="min-w-[420px]">
            <div className="mb-1.5 grid grid-cols-[1fr_1fr_auto] gap-2.5 px-1">
              <span className="text-[11px] font-bold uppercase tracking-[0.13em] text-ink-faint">
                Revenue in window
              </span>
              <span className="text-[11px] font-bold uppercase tracking-[0.13em] text-ink-faint">
                Max card value
              </span>
              <span className="w-9" />
            </div>

            <div className="grid gap-2">
              {draft.ladder.map((tier, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2.5">
                  <input
                    type="number"
                    min={0}
                    step={50}
                    className={`${INPUT_BASE} tabular-nums`}
                    value={tier.minRevenueUsd}
                    aria-label={`Rung ${i + 1} minimum revenue in dollars`}
                    onChange={(e) =>
                      patchLadder(i, { minRevenueUsd: num(e.currentTarget.value) })
                    }
                  />
                  <input
                    type="number"
                    min={0}
                    step={1}
                    className={`${INPUT_BASE} tabular-nums`}
                    value={tier.maxCardValueUsd}
                    aria-label={`Rung ${i + 1} maximum card value in dollars`}
                    onChange={(e) =>
                      patchLadder(i, { maxCardValueUsd: num(e.currentTarget.value) })
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({ ...draft, ladder: draft.ladder.filter((_, j) => j !== i) })
                    }
                    disabled={draft.ladder.length <= 1}
                    aria-label={`Remove rung ${i + 1}`}
                    title="Remove rung"
                    className="grid size-9 place-items-center rounded-full border border-hair bg-surface text-ink-soft shadow-lift1 transition-colors duration-200 hover:border-hair-strong hover:text-accent-deep disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Trash size={15} weight="duotone" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Field>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button type="button" onClick={addRung}>
          <Plus size={15} weight="bold" />
          Add rung
        </Button>
        <span className="text-[12.5px] text-ink-faint">
          {draft.ladder.length} rung{draft.ladder.length === 1 ? "" : "s"}, top allows{" "}
          {usd(draft.ladder.length ? draft.ladder[draft.ladder.length - 1].maxCardValueUsd : 0)}
        </span>
      </div>

      {outOfOrder && (
        <p className="mt-3 rounded-2xl border border-accent-line bg-accent-wash px-4 py-3 text-[13px] font-semibold text-accent-deep">
          Rungs are not ascending by revenue. The engine sorts them on read, but the table is easier
          to reason about in order.
        </p>
      )}

      <div className="mt-5 grid gap-4 border-t border-hair pt-5 md:grid-cols-2 xl:grid-cols-3">
        <NumberInput
          label="Window minutes"
          suffix="min"
          min={1}
          step={5}
          value={draft.windowMinutes}
          hint="How far back revenue counts toward the current rung."
          onChange={(e) => setDraft({ ...draft, windowMinutes: num(e.currentTarget.value) })}
        />
        <NumberInput
          label="Bulk band"
          suffix="USD"
          min={0}
          step={1}
          value={draft.bulkBandUsd}
          hint="At or below this a card is always available and never debits the pool."
          onChange={(e) => setDraft({ ...draft, bulkBandUsd: num(e.currentTarget.value) })}
        />
        <NumberInput
          label="Premium attempt rate"
          min={0}
          max={1}
          step={0.01}
          value={draft.premiumAttemptRate}
          hint="Between 0 and 1. At 0.18 roughly eighteen spins in a hundred may reach above the bulk band."
          onChange={(e) => setDraft({ ...draft, premiumAttemptRate: num(e.currentTarget.value) })}
        />
        <NumberInput
          label="Coverage multiplier"
          suffix="x"
          min={1}
          step={1}
          value={draft.coverageMultiplier}
          hint="Each premium release debits value times this from the pool, so the gate closes behind it."
          onChange={(e) => setDraft({ ...draft, coverageMultiplier: num(e.currentTarget.value) })}
        />
        {/*
          Read only on purpose. The floor is 1 - 1/coverage, so it cannot be set
          independently: a second dial could only agree with this or be silently
          overridden by it.
        */}
        <div className="rounded-card border border-hair bg-sunk px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.09em] text-ink-faint">
            Margin floor (computed)
          </p>
          <p className="mt-1 text-[19px] font-extrabold tabular-nums">
            {draft.coverageMultiplier > 1
              ? `${((1 - 1 / draft.coverageMultiplier) * 100).toFixed(1)}%`
              : "n/a"}
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
            Derived from coverage as 1 minus 1 over {draft.coverageMultiplier || "c"}. Raise
            coverage to raise the floor.
          </p>
        </div>
        <NumberInput
          label="Jackpot share"
          suffix="%"
          min={0}
          max={100}
          step={1}
          value={draft.jackpotSharePct}
          disabled={!draft.jackpotEnabled}
          hint="Share of window revenue held back from routine premiums and saved for a jackpot pull."
          onChange={(e) => setDraft({ ...draft, jackpotSharePct: num(e.currentTarget.value) })}
        />
      </div>

      <div className="mt-4">
        <ToggleRow
          label="Jackpot reserve"
          hint="Sets aside a slice of revenue that routine premium releases cannot touch."
          checked={draft.jackpotEnabled}
          onChange={(jackpotEnabled) => setDraft({ ...draft, jackpotEnabled })}
        />
      </div>

      <div className="mt-5 border-t border-hair pt-4">
        <SaveButton dirty={dirty} onSave={save} label="Save release matrix" />
      </div>
    </Panel>
  );
}
