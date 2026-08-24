"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Machine } from "@/lib/machines";
import type { InventoryCard } from "@/lib/shopify/types";
import { PokeBall } from "./Icons";
import { cx } from "./ui";

type Claim = "pending" | "held" | "exhausted";
type Phase = "spin" | "charge" | "burst" | "done";

/** Minimum spin so a fast claim still feels like an event, not a jump cut. */
const MIN_SPIN_MS = 2200;
const CHARGE_MS = 620;
const BURST_MS = 520;

/**
 * Reveal sequence.
 *
 * A chrome foil pack spins on its vertical axis while the server atomically
 * claims a card. The card is reserved the moment the spin starts, so it can
 * never be double-sold. If the storefront takes the candidate first the server
 * re-rolls, and the spin simply keeps going: the animation is a loop rather
 * than a fixed clip, so contention never shows as a stall.
 *
 * spin (loops, variable) -> charge (accelerate + brighten) -> burst -> reveal
 */
export default function SpinStage({
  machine,
  userId,
  onClaimed,
  onExhausted,
}: {
  machine: Machine;
  userId: string;
  onClaimed: (spinId: string, card: InventoryCard) => void;
  onExhausted: () => void;
}) {
  const [claim, setClaim] = useState<Claim>("pending");
  const [phase, setPhase] = useState<Phase>("spin");
  const [attempts, setAttempts] = useState(0);
  const [reroll, setReroll] = useState(false);

  const held = useRef<{ spinId: string; card: InventoryCard } | null>(null);
  const startedAt = useRef(Date.now());
  const settled = useRef(false);
  const idemKey = useRef(
    `${machine.id}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );
  const cbs = useRef({ onClaimed, onExhausted, userId, machineId: machine.id });
  cbs.current = { onClaimed, onExhausted, userId, machineId: machine.id };

  /** Claim loop. Runs once; everything mutable is read through refs. */
  useEffect(() => {
    let cancelled = false;

    (async () => {
      for (let round = 0; round < 20 && !cancelled; round++) {
        try {
          const res = await fetch("/api/spin/start", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              machineId: cbs.current.machineId,
              userId: cbs.current.userId,
              idempotencyKey: idemKey.current,
            }),
          });
          const data = await res.json();
          if (cancelled) return;
          setAttempts(data.attempts ?? 0);

          if (data.status === "claimed" && data.card) {
            held.current = { spinId: data.spinId, card: data.card };
            setClaim("held");
            return;
          }
          if (data.status === "exhausted") {
            setClaim("exhausted");
            cbs.current.onExhausted();
            return;
          }
          setReroll(true);
        } catch {
          if (cancelled) return;
          setReroll(true);
        }
        await new Promise((r) => setTimeout(r, 600));
      }
      if (!cancelled && !held.current) {
        setClaim("exhausted");
        cbs.current.onExhausted();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  /** Phase machine: only leave the loop once a card is genuinely held. */
  useEffect(() => {
    if (claim !== "held" || phase !== "spin") return;
    const wait = Math.max(0, MIN_SPIN_MS - (Date.now() - startedAt.current));
    const t = setTimeout(() => setPhase("charge"), wait);
    return () => clearTimeout(t);
  }, [claim, phase]);

  useEffect(() => {
    if (phase === "charge") {
      const t = setTimeout(() => setPhase("burst"), CHARGE_MS);
      return () => clearTimeout(t);
    }
    if (phase === "burst") {
      const t = setTimeout(() => setPhase("done"), BURST_MS);
      return () => clearTimeout(t);
    }
  }, [phase]);

  const finish = useCallback(() => {
    if (settled.current || !held.current) return;
    settled.current = true;
    cbs.current.onClaimed(held.current.spinId, held.current.card);
  }, []);

  useEffect(() => {
    if (phase === "done") finish();
  }, [phase, finish]);

  // Spin tightens and the foil goes white hot as the burst approaches.
  const packVars =
    phase === "charge"
      ? { "--spin-dur": "180ms", "--sweep-dur": "0.4s", "--pack-bright": "3.2",
          "--pack-glow": "120px", "--pack-glow-a": "0.95" }
      : { "--spin-dur": "900ms", "--sweep-dur": "1.6s", "--pack-bright": "1",
          "--pack-glow": "34px", "--pack-glow-a": "0.35" };

  return (
    <div className="fixed inset-0 z-95 grid place-items-center overflow-hidden bg-[#0c1018]">
      {/* Ambient pool of light under the pack. */}
      <div
        className="pointer-events-none absolute size-[70vmin] rounded-full opacity-60 blur-[80px]"
        style={{ background: "radial-gradient(circle, rgba(120,150,200,0.5), transparent 70%)" }}
      />

      {phase !== "burst" && phase !== "done" && (
        <div className="[perspective:1400px]">
          <div
            className="pack-spin relative"
            style={packVars as React.CSSProperties}
          >
            <div className="pack-face grid h-[46vmin] max-h-[420px] w-[32vmin] max-w-[290px] place-items-center rounded-[18px]">
              <PokeBall size={54} />
            </div>
          </div>
        </div>
      )}

      {phase === "burst" && (
        <>
          <div className="burst-rays pointer-events-none absolute size-[140vmax] opacity-0" />
          <div
            className="burst-core pointer-events-none absolute size-[60vmin] rounded-full"
            style={{ background: "radial-gradient(circle, #fff 0%, rgba(255,255,255,0.85) 38%, transparent 72%)" }}
          />
          <div className="whiteout-veil pointer-events-none absolute inset-0 bg-white" />
        </>
      )}

      <div className="absolute inset-x-0 top-5 flex justify-between gap-3 px-4 sm:px-6">
        <span className={TAG}>{machine.name}</span>
        <span className={cx(TAG, claim === "held" && "border-[#4f9d69]/50 bg-[#4f9d69]/25")}>
          {claim === "held" ? (
            "Card reserved"
          ) : (
            <>
              <PokeBall size={16} spinning />
              Reserving
            </>
          )}
        </span>
      </div>

      {reroll && claim === "pending" && (
        <div
          className="absolute bottom-8 left-1/2 flex max-w-[min(92vw,620px)] -translate-x-1/2 items-center gap-3 rounded-full bg-surface px-5.5 py-3.5 text-[13.5px] font-semibold text-ink shadow-lift3 sm:bottom-12"
          role="status"
          aria-live="polite"
        >
          <span className="size-2.5 shrink-0 rounded-full bg-accent animate-breathe" />
          Someone bought that one. Picking another card for you
          {attempts > 1 && (
            <em className="font-medium not-italic text-ink-faint">{attempts} tried</em>
          )}
        </div>
      )}
    </div>
  );
}

const TAG =
  "inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 " +
  "px-4 py-2.5 text-[13px] font-bold text-white backdrop-blur-md";
