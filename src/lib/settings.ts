import { MACHINES } from "./machines";

/**
 * Merchant settings: shapes, defaults and validation.
 *
 * Deliberately stored as a JSON file rather than in Postgres. This is the
 * single tenant build, and the multi-tenant migration will move all of it into
 * a per-store row. Keeping it out of the schema now means that migration is a
 * read of one file instead of a data model unpick.
 *
 * This module stays free of node built ins on purpose: the admin UI imports the
 * option lists from here, so anything it touches has to survive the client
 * bundle. The file IO lives in src/app/api/settings/store.ts.
 *
 * The release matrix is NOT here. That lives in the DB and is edited through
 * GET and PATCH /api/matrix.
 */

export type TcgPool = "pokemon" | "magic" | "onepiece" | "lorcana" | "dragonball";

export const TCG_POOLS: { id: TcgPool; label: string }[] = [
  { id: "pokemon", label: "Pokemon" },
  { id: "magic", label: "Magic: The Gathering" },
  { id: "onepiece", label: "One Piece" },
  { id: "lorcana", label: "Lorcana" },
  { id: "dragonball", label: "Dragon Ball" },
];

const POOL_IDS = new Set<string>(TCG_POOLS.map((p) => p.id));

/** The pack art shipped with the app. Merchants may point at their own asset. */
export const DEFAULT_MACHINE_IMAGE = "/machine.png";

export type RevealAnimation = "chrome-spin" | "instant" | "fade";

export const REVEAL_ANIMATIONS: { id: RevealAnimation; label: string }[] = [
  { id: "chrome-spin", label: "Chrome pack spin" },
  { id: "instant", label: "Instant reveal" },
  { id: "fade", label: "Fade" },
];

const ANIMATION_IDS = new Set<string>(REVEAL_ANIMATIONS.map((a) => a.id));

export type MixedDrawMode = "one-from-each" | "random-combined";

export const MIXED_DRAW_MODES: { id: MixedDrawMode; label: string; help: string }[] = [
  {
    id: "one-from-each",
    label: "One from each enabled pool",
    help: "A reveal cycles the enabled games in turn, so every game shows up.",
  },
  {
    id: "random-combined",
    label: "Random from combined pool",
    help: "All enabled games are merged into one pool and drawn from at random.",
  },
];

const DRAW_MODE_IDS = new Set<string>(MIXED_DRAW_MODES.map((m) => m.id));

export interface MachineSetting {
  id: string;
  name: string;
  tagline: string;
  /** Which TCG pool this cabinet draws from. */
  pool: TcgPool;
  /** The image a player clicks to play this cabinet. */
  imageUrl: string;
}

export interface ColourScheme {
  accent: string;
  surface: string;
  ink: string;
}

export interface RevealSettings {
  /** 1 to 10. */
  cardsPerReveal: number;
  animation: RevealAnimation;
}

export interface PoolSettings {
  enabled: TcgPool[];
  mixedVariety: boolean;
  mixedDrawMode: MixedDrawMode;
}

/**
 * What a play costs and what you call it.
 *
 * The name is cosmetic, the packs are not: the server prices a purchase from
 * this list, never from the request body, so these figures are the ones the
 * whole economy is measured against.
 */
export interface CurrencySettings {
  /** "credit", "gem", "rip". Shown throughout the player UI. */
  singular: string;
  plural: string;
  /** Icon shown beside a balance. Empty falls back to the built in coin. */
  iconUrl: string;
}

export interface CreditPackSetting {
  id: string;
  label: string;
  priceUsd: number;
  credits: number;
  /** Optional ribbon, for example "Best value". */
  badge: string;
}

export const DEFAULT_CURRENCY: CurrencySettings = {
  singular: "credit",
  plural: "credits",
  iconUrl: "",
};

export const DEFAULT_PACKS: CreditPackSetting[] = [
  { id: "starter", label: "Single Rip", priceUsd: 4.99, credits: 1, badge: "" },
  { id: "double", label: "Double Rip", priceUsd: 8.99, credits: 2, badge: "Popular" },
  { id: "bulk", label: "Five Pack", priceUsd: 19.98, credits: 5, badge: "Best value" },
];

export interface AppSettings {
  machines: MachineSetting[];
  colours: ColourScheme;
  reveal: RevealSettings;
  pools: PoolSettings;
  currency: CurrencySettings;
  packs: CreditPackSetting[];
}

export interface SettingsPatch {
  machines?: MachineSetting[];
  colours?: Partial<ColourScheme>;
  reveal?: Partial<RevealSettings>;
  pools?: Partial<PoolSettings>;
  currency?: Partial<CurrencySettings>;
  packs?: CreditPackSetting[];
}

const packSlug = (v: unknown, fallback: string) => {
  const out = String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "");
  return out || fallback;
};

export function normaliseCurrency(input: unknown, base = DEFAULT_CURRENCY): CurrencySettings {
  const o = (input ?? {}) as Partial<CurrencySettings>;
  const singular = String(o.singular ?? base.singular).trim().slice(0, 24) || base.singular;
  const plural = String(o.plural ?? base.plural).trim().slice(0, 24) || `${singular}s`;
  return { singular, plural, iconUrl: String(o.iconUrl ?? base.iconUrl).trim().slice(0, 500) };
}

/**
 * Packs are money. A pack that grants credits for nothing, or grants none at
 * all, would break revenue recognition, so both are clamped rather than saved.
 */
export function normalisePacks(input: unknown, base = DEFAULT_PACKS): CreditPackSetting[] {
  if (!Array.isArray(input)) return base.map((p) => ({ ...p }));
  const seen = new Set<string>();
  const out: CreditPackSetting[] = [];
  for (const [i, raw] of input.entries()) {
    const o = (raw ?? {}) as Partial<CreditPackSetting>;
    let id = packSlug(o.id, `pack-${i + 1}`);
    while (seen.has(id)) id = `${id}-${out.length + 1}`;
    seen.add(id);
    const price = Number(o.priceUsd);
    const credits = Math.round(Number(o.credits));
    out.push({
      id,
      label: String(o.label ?? "").trim().slice(0, 48) || `Pack ${i + 1}`,
      priceUsd: Number.isFinite(price) && price > 0 ? Math.round(price * 100) / 100 : 0.01,
      credits: Number.isFinite(credits) && credits > 0 ? Math.min(9999, credits) : 1,
      badge: String(o.badge ?? "").trim().slice(0, 24),
    });
  }
  return out.length ? out : base.map((p) => ({ ...p }));
}

/** Seeded from the hardcoded cabinets so a fresh install already has content. */
export function defaultSettings(): AppSettings {
  return {
    machines: MACHINES.map((m) => ({
      id: m.id,
      name: m.name,
      tagline: m.tagline,
      pool: "pokemon",
      imageUrl: DEFAULT_MACHINE_IMAGE,
    })),
    colours: { accent: "#d94f45", surface: "#ffffff", ink: "#1b1f27" },
    reveal: { cardsPerReveal: 1, animation: "chrome-spin" },
    pools: {
      enabled: ["pokemon"],
      mixedVariety: false,
      mixedDrawMode: "one-from-each",
    },
    currency: { ...DEFAULT_CURRENCY },
    packs: DEFAULT_PACKS.map((p) => ({ ...p })),
  };
}

const str =(v: unknown, fallback: string): string =>
  typeof v === "string" && v.trim() !== "" ? v : fallback;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function int(v: unknown, fallback: number, lo: number, hi: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return clamp(Math.round(n), lo, hi);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function slug(name: string, index: number): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return base || `machine-${index + 1}`;
}

/** Normalises any stored or submitted shape into a complete, valid AppSettings. */
export function normalise(input: unknown, base: AppSettings = defaultSettings()): AppSettings {
  const raw = isRecord(input) ? input : {};

  const machinesRaw = Array.isArray(raw.machines) ? raw.machines : null;
  const machines: MachineSetting[] = machinesRaw
    ? machinesRaw.filter(isRecord).map((m, i) => {
        const name = str(m.name, `Machine ${i + 1}`);
        const poolValue = typeof m.pool === "string" && POOL_IDS.has(m.pool) ? m.pool : "pokemon";
        const o = (input ?? {}) as Partial<AppSettings>;
  return {
          id: str(m.id, slug(name, i)),
          name,
          tagline: typeof m.tagline === "string" ? m.tagline : "",
          pool: poolValue as TcgPool,
          imageUrl: str(m.imageUrl, DEFAULT_MACHINE_IMAGE),
        };
      })
    : base.machines;

  const coloursRaw = isRecord(raw.colours) ? raw.colours : {};
  const colours: ColourScheme = {
    accent: str(coloursRaw.accent, base.colours.accent),
    surface: str(coloursRaw.surface, base.colours.surface),
    ink: str(coloursRaw.ink, base.colours.ink),
  };

  const revealRaw = isRecord(raw.reveal) ? raw.reveal : {};
  const animation =
    typeof revealRaw.animation === "string" && ANIMATION_IDS.has(revealRaw.animation)
      ? (revealRaw.animation as RevealAnimation)
      : base.reveal.animation;
  const reveal: RevealSettings = {
    cardsPerReveal: int(revealRaw.cardsPerReveal, base.reveal.cardsPerReveal, 1, 10),
    animation,
  };

  const poolsRaw = isRecord(raw.pools) ? raw.pools : {};
  const enabled = Array.isArray(poolsRaw.enabled)
    ? (poolsRaw.enabled.filter(
        (p): p is TcgPool => typeof p === "string" && POOL_IDS.has(p)
      ) as TcgPool[])
    : base.pools.enabled;
  const drawMode =
    typeof poolsRaw.mixedDrawMode === "string" && DRAW_MODE_IDS.has(poolsRaw.mixedDrawMode)
      ? (poolsRaw.mixedDrawMode as MixedDrawMode)
      : base.pools.mixedDrawMode;
  const pools: PoolSettings = {
    // Never persist a state with nothing to draw from.
    enabled: enabled.length ? Array.from(new Set(enabled)) : ["pokemon"],
    mixedVariety:
      typeof poolsRaw.mixedVariety === "boolean"
        ? poolsRaw.mixedVariety
        : base.pools.mixedVariety,
    mixedDrawMode: drawMode,
  };

  return {
    machines,
    colours,
    reveal,
    pools,
    currency: normaliseCurrency((input as Partial<AppSettings> | null)?.currency, base.currency),
    packs: normalisePacks((input as Partial<AppSettings> | null)?.packs, base.packs),
  };
}

/** Section level merge: only the sections present in the patch are replaced. */
export function mergePatch(current: AppSettings, patch: SettingsPatch): AppSettings {
  const merged: AppSettings = {
    machines: patch.machines ?? current.machines,
    colours: { ...current.colours, ...(patch.colours ?? {}) },
    reveal: { ...current.reveal, ...(patch.reveal ?? {}) },
    pools: { ...current.pools, ...(patch.pools ?? {}) },
    currency: { ...current.currency, ...(patch.currency ?? {}) },
    packs: patch.packs ?? current.packs,
  };
  return normalise(merged, current);
}
