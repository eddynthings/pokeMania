export type Tier = "Common" | "Uncommon" | "Rare" | "Ultra Rare" | "Grail";

export interface Card {
  id: string;
  name: string;
  set: string;
  number: string;
  rarity: string;
  hp: string | null;
  types: string[];
  artist: string | null;
  year: string;
  image: string;
  market: number;
  tier: Tier;
}

/** A card the player has actually won. `uid` is unique per pull. */
export interface WonCard extends Card {
  uid: string;
  wonAt: number;
  machineId: string;
}

export type ShipmentStatus = "processing" | "in_transit" | "delivered";

export interface Shipment {
  id: string;
  cards: WonCard[];
  groups: number;
  cost: number;
  createdAt: number;
  etaStart: number;
  etaEnd: number;
  status: ShipmentStatus;
}

export interface LedgerEntry {
  id: string;
  at: number;
  kind: "credit_purchase" | "spin" | "shipping";
  note: string;
  amountUsd?: number;
  credits?: number;
}

export interface GameState {
  credits: number;
  vault: WonCard[];
  shipments: Shipment[];
  ledger: LedgerEntry[];
}
