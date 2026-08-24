import "server-only";
import type { Tier } from "./tiers";

/**
 * Pull weights. Server only, on purpose.
 *
 * These are the actual odds. Shipping them in the client bundle would let
 * anyone read the drop rates straight out of the JavaScript.
 */
const ODDS: Record<string, Record<Tier, number>> = {
  flex: { Common: 50, Uncommon: 27, Rare: 15, "Ultra Rare": 6.5, Grail: 1.5 },
  neon: { Common: 44, Uncommon: 27, Rare: 18, "Ultra Rare": 8.5, Grail: 2.5 },
  alley: { Common: 38, Uncommon: 26, Rare: 21, "Ultra Rare": 11, Grail: 4 },
};

export function oddsFor(machineId: string): Record<Tier, number> {
  return ODDS[machineId] ?? ODDS.flex;
}
