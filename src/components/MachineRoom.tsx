"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, CurrencyDollar, Info } from "@phosphor-icons/react";
import TopBar from "@/components/TopBar";
import CreditsModal from "@/components/CreditsModal";
import CheckoutModal from "@/components/CheckoutModal";
import SpinStage from "@/components/SpinStage";
import RevealCard from "@/components/RevealCard";
import AccountView from "@/components/AccountView";
import ChaseBanner from "@/components/ChaseBanner";
import { useCurrency } from "@/components/CurrencyContext";
import { Button, EmptyState, Panel } from "@/components/ui";
import { machineById } from "@/lib/machines";
import { useGame, type CreditPack } from "@/lib/store";
import type { InventoryCard } from "@/lib/shopify/types";
import type { WonCard } from "@/lib/types";
import { Prohibit } from "@phosphor-icons/react";

type View = "room" | "spin" | "reveal" | "account" | "soldout";
type Modal =
  | { type: "credits"; reason: "empty" | "browse" }
  | { type: "checkout"; pack: CreditPack }
  | null;

function toWon(card: InventoryCard, machineId: string): WonCard {
  return {
    id: card.id,
    name: card.name,
    set: card.setName,
    number: card.number,
    rarity: card.rarity,
    hp: card.hp ?? null,
    types: card.types ?? [],
    artist: card.artist ?? null,
    year: card.year ?? "",
    image: card.image,
    market: card.priceUsd,
    tier: card.tier,
    uid: `${card.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    wonAt: Date.now(),
    machineId,
  };
}

export default function MachineRoom({ machineId }: { machineId: string }) {
  const machine = machineById(machineId);
  const { state, dispatch } = useGame();
  const { currency } = useCurrency();
  const [view, setView] = useState<View>("room");
  const [modal, setModal] = useState<Modal>(null);
  const [won, setWon] = useState<WonCard | null>(null);
  const [orderNumber, setOrderNumber] = useState<string | null>(null);
  const [userId, setUserId] = useState("guest");

  useEffect(() => {
    let id = localStorage.getItem("arcade-user-id");
    if (!id) {
      id = `u-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem("arcade-user-id", id);
    }
    setUserId(id);
  }, []);

  const play = useCallback(() => {
    if (state.credits < machine.costCredits) {
      setModal({ type: "credits", reason: "empty" });
      return;
    }
    dispatch({ type: "SPEND_CREDIT", machineId: machine.id, machineName: machine.name });
    setOrderNumber(null);
    setView("spin");
  }, [state.credits, dispatch, machine]);

  const onClaimed = useCallback(
    async (spinId: string, card: InventoryCard) => {
      const w = toWon(card, machine.id);
      dispatch({ type: "WIN_CARD", card: w });
      setWon(w);
      setView("reveal");
      try {
        const res = await fetch("/api/spin/commit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ spinId, email: `${userId}@mystery-arcade.test` }),
        });
        const data = await res.json();
        if (data.shopifyOrderId) {
          setOrderNumber(String(data.shopifyOrderId).split("/").pop() ?? null);
        }
      } catch {
        /* card is still held; the reaper releases it if commit never lands */
      }
    },
    [dispatch, machine.id, userId]
  );

  const onExhausted = useCallback(() => {
    dispatch({
      type: "BUY_CREDITS",
      pack: { id: "refund", priceUsd: 0, credits: 1, label: "Spin refund" },
    });
    setView("soldout");
  }, [dispatch]);

  const completePurchase = useCallback(
    async (pack: CreditPack) => {
      try {
        await fetch("/api/credits/purchase", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ packId: pack.id, userId }),
        });
      } catch {
        /* credits still granted locally; the ledger reconciles server-side */
      }
      dispatch({ type: "BUY_CREDITS", pack });
      setModal(null);
    },
    [dispatch, userId]
  );

  return (
    <div className="flex min-h-[100dvh] flex-col bg-canvas">
      {view !== "spin" && (
        <TopBar
          view={view === "account" ? "account" : "arcade"}
          onNavigate={(v) => setView(v === "account" ? "account" : "room")}
          onBuyCredits={() => setModal({ type: "credits", reason: "browse" })}
        />
      )}

      {view === "room" && (
        <main className="alley-scrim relative flex flex-1 flex-col overflow-hidden bg-[url('/back_streets.jpg')] bg-cover bg-[center_58%]">
          <div className="relative z-2 flex items-center justify-between gap-3 px-4 pt-4 sm:px-8">
            <a
              href="/"
              className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-[13px] font-semibold text-white backdrop-blur-md transition-transform duration-300 hover:-translate-y-px"
            >
              <ArrowLeft size={15} weight="bold" />
              All machines
            </a>
          </div>

          <div className="relative z-2 px-4 pt-4 sm:px-8">
            <ChaseBanner machineId={machine.id} />
          </div>

          {/* Cabinet left, controls right. The machine is the subject. */}
          <div className="relative z-2 grid flex-1 items-center gap-6 px-4 pb-8 pt-4 sm:px-8 md:grid-cols-[1.1fr_minmax(0,0.9fr)]">
            <div className="flex justify-center">
              <span className="[filter:drop-shadow(0_28px_34px_rgba(6,10,18,0.8))]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/machine.png"
                  alt={machine.name}
                  className="h-[min(52vh,440px)] w-auto"
                  style={{ filter: `hue-rotate(${machine.hue}deg) saturate(1.05)` }}
                  draggable={false}
                />
              </span>
            </div>

            <div className="mx-auto w-full max-w-[420px] rounded-panel border border-white/12 bg-black/55 p-5 backdrop-blur-md sm:p-6">
              <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-white">
                {machine.name}
              </h1>
              <p className="mt-1 text-[13.5px] text-white/65">{machine.tagline}</p>

              <div className="my-5 h-px bg-white/10" />

              <Button
                variant="primary"
                size="lg"
                full
                onClick={play}
                className="!text-[16px]"
              >
                <CurrencyDollar size={19} weight="bold" />
                Mystery Purchase
              </Button>

              <p className="mt-2.5 text-center text-[12.5px] text-white/55">
                {machine.costCredits} {machine.costCredits === 1 ? currency.singular : currency.plural} · you always get a card
              </p>

              <Button
                variant="onDark"
                full
                className="mt-4"
                onClick={() => setModal({ type: "credits", reason: "browse" })}
              >
                Buy {currency.plural}
              </Button>

              <p className="mt-4 flex items-start gap-2 text-[12px] leading-relaxed text-white/45">
                <Info size={14} weight="duotone" className="mt-0.5 shrink-0" />
                Cards come straight from live store stock and are reserved the moment you play.
              </p>
            </div>
          </div>
        </main>
      )}

      {view === "spin" && (
        <SpinStage
          machine={machine}
          userId={userId}
          onClaimed={onClaimed}
          onExhausted={onExhausted}
        />
      )}

      {view === "reveal" && won && (
        <RevealCard
          card={won}
          orderNumber={orderNumber}
          vaultCount={state.vault.length}
          onKeepPlaying={() => setView("room")}
          onShip={() => setView("account")}
        />
      )}

      {view === "soldout" && (
        <div className="grid flex-1 place-items-center px-5 py-10">
          <Panel className="max-w-[480px] text-center">
            <EmptyState
              art={<Prohibit size={44} weight="duotone" />}
              title="This machine is empty"
              body="Every card it offers sold out while you were playing. Your credit is back in your balance, nothing was charged."
            />
            <Button variant="primary" full className="mt-2" onClick={() => setView("room")}>
              Back to the machine
            </Button>
          </Panel>
        </div>
      )}

      {view === "account" && <AccountView onBack={() => setView("room")} />}

      {modal?.type === "credits" && (
        <CreditsModal
          reason={modal.reason}
          onClose={() => setModal(null)}
          onCheckout={(pack) => setModal({ type: "checkout", pack })}
        />
      )}
      {modal?.type === "checkout" && (
        <CheckoutModal
          pack={modal.pack}
          onBack={() => setModal({ type: "credits", reason: "browse" })}
          onComplete={completePurchase}
        />
      )}
    </div>
  );
}
