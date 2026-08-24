"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useReducer,
} from "react";
import type { CreditPack } from "./packs";
import type { GameState, LedgerEntry, Shipment, WonCard } from "./types";
import { businessDaysFrom, groupsFor, shippingCost } from "./shipping";

// Re-exported so existing client imports keep working.
export { CREDIT_PACKS, type CreditPack } from "./packs";

const STORAGE_KEY = "mystery-arcade-state-v1";

const initialState: GameState = {
  credits: 0,
  vault: [],
  shipments: [],
  ledger: [],
};

type Action =
  | { type: "HYDRATE"; state: GameState }
  | { type: "BUY_CREDITS"; pack: CreditPack }
  | { type: "SPEND_CREDIT"; machineId: string; machineName: string }
  | { type: "WIN_CARD"; card: WonCard }
  | { type: "SHIP_VAULT" }
  | { type: "RESET" };

function entry(e: Omit<LedgerEntry, "id" | "at">): LedgerEntry {
  return {
    ...e,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    at: Date.now(),
  };
}

function reducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case "HYDRATE":
      return action.state;

    case "BUY_CREDITS":
      return {
        ...state,
        credits: state.credits + action.pack.credits,
        ledger: [
          entry({
            kind: "credit_purchase",
            note: `${action.pack.label}: ${action.pack.credits} credit${
              action.pack.credits > 1 ? "s" : ""
            }`,
            amountUsd: action.pack.priceUsd,
            credits: action.pack.credits,
          }),
          ...state.ledger,
        ],
      };

    case "SPEND_CREDIT":
      if (state.credits < 1) return state;
      return {
        ...state,
        credits: state.credits - 1,
        ledger: [
          entry({
            kind: "spin",
            note: `Spin at ${action.machineName}`,
            credits: -1,
          }),
          ...state.ledger,
        ],
      };

    case "WIN_CARD":
      return { ...state, vault: [action.card, ...state.vault] };

    case "SHIP_VAULT": {
      if (state.vault.length === 0) return state;
      const now = Date.now();
      const cost = shippingCost(state.vault.length);
      const shipment: Shipment = {
        id: `SHP-${now.toString(36).toUpperCase()}`,
        cards: state.vault,
        groups: groupsFor(state.vault.length),
        cost,
        createdAt: now,
        etaStart: businessDaysFrom(now, 5),
        etaEnd: businessDaysFrom(now, 7),
        status: "processing",
      };
      return {
        ...state,
        vault: [],
        shipments: [shipment, ...state.shipments],
        ledger: [
          entry({
            kind: "shipping",
            note: `Shipment ${shipment.id}: ${shipment.cards.length} card${
              shipment.cards.length > 1 ? "s" : ""
            } in ${shipment.groups} group${shipment.groups > 1 ? "s" : ""}`,
            amountUsd: cost,
          }),
          ...state.ledger,
        ],
      };
    }

    case "RESET":
      return initialState;

    default:
      return state;
  }
}

interface Ctx {
  state: GameState;
  dispatch: React.Dispatch<Action>;
}

const GameContext = createContext<Ctx | null>(null);

export function GameProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  // Restore once on mount.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) dispatch({ type: "HYDRATE", state: JSON.parse(saved) });
    } catch {
      /* corrupted save, start fresh */
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* quota or private mode, non-fatal */
    }
  }, [state]);

  const value = useMemo(() => ({ state, dispatch }), [state]);
  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame(): Ctx {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error("useGame must be used inside <GameProvider>");
  return ctx;
}
