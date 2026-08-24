

/**
 * Public machine definition. Pull odds deliberately live in machines.server.ts
 * so they never reach the browser bundle.
 */
export interface Machine {
  id: string;
  name: string;
  tagline: string;
  /** CSS hue-rotate applied to the sprite so each cabinet reads differently. */
  hue: number;
  glow: string;
  costCredits: number;
  /** Qualitative lean shown to players. Not the real weights. */
  rarityLean: 1 | 2 | 3;
}

export const MACHINES: Machine[] = [
  {
    id: "flex",
    name: "Fumble to Flex",
    tagline: "Have a Ripping Time",
    hue: 0,
    glow: "#ff4d6d",
    costCredits: 1,
    rarityLean: 1,
  },
  {
    id: "neon",
    name: "Neon Nightmarket",
    tagline: "After Hours Pulls",
    hue: 155,
    glow: "#2ee6a8",
    costCredits: 1,
    rarityLean: 2,
  },
  {
    id: "alley",
    name: "Back Alley Bangers",
    tagline: "High Risk, High Holo",
    hue: 255,
    glow: "#9b7bff",
    costCredits: 1,
    rarityLean: 3,
  },
];

export function machineById(id: string): Machine {
  return MACHINES.find((m) => m.id === id) ?? MACHINES[0];
}
