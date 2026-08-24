# Release Matrix contract (single tenant)

Authoritative shape for the matrix config, its API, and the DB tables.
Anything building UI or analysis against the matrix must follow this.

## Core idea

Card eligibility is gated on **store revenue in a rolling window**, not on what
any one player spent. A **ladder** maps revenue to an allowed card value band.
Handing out a premium card **debits** the pool so the gate closes behind it.

Calibration target (from the operator):
- $1,000 revenue in window  ->  releasable cards $5 to $20
- Never release a card that wipes out the margin. A $2,000 window must never
  release a $1,500 card.
- Maintain a large enough margin to restock inventory.

## TypeScript config

```ts
export interface MatrixTier {
  /** Inclusive lower bound of pooled revenue for this rung, USD. */
  minRevenueUsd: number;
  /** Highest card market value releasable while on this rung, USD. */
  maxCardValueUsd: number;
}

export interface MatrixConfig {
  /** Rolling revenue window. */
  windowMinutes: number;              // default 60

  /** Revenue ladder, ascending by minRevenueUsd. First rung should be 0. */
  ladder: MatrixTier[];

  /** At or below this a card is bulk: always available, never debits. */
  bulkBandUsd: number;                // default 5

  /** Chance a spin is even allowed above the bulk band. Keeps rares rare. */
  premiumAttemptRate: number;         // 0..1, default 0.18

  /** Coverage consumed per premium release = value * this. */
  coverageMultiplier: number;         // default 10

  // NOTE: `floorCeilingUsd` and `maxCeilingUsd` were REMOVED. The ladder now
  // supplies both the floor (first rung) and the cap (top rung).

  /** 'debit' subtracts coverage; 'reset' wipes the window. */
  ceilingMode: "debit" | "reset";

  /** Payout must never push gross margin below this, in percent. */
  hardMarginFloorPct: number;         // default 70

  /** Jackpot reserve: share of revenue that routine premiums cannot touch. */
  jackpotEnabled: boolean;            // default false
  jackpotSharePct: number;            // default 30

  /** Stops one player hoovering every rare. 0 disables. */
  perPlayerCooldownMinutes: number;   // default 0
}
```

## Default ladder

| Revenue in window | Max card value |
|---|---|
| $0        | $5   |
| $250      | $10  |
| $500      | $15  |
| $1,000    | $20  |
| $2,500    | $45  |
| $5,000    | $90  |
| $10,000   | $185 |
| $25,000   | $450 |
| $50,000   | $900 |

Roughly 2% of revenue, deliberately conservative, and fully editable.

## HTTP API

- `GET  /api/matrix` -> `{ state, profit, explain }`
- `PATCH /api/matrix` body `Partial<MatrixConfig>` -> `{ ok, config }`
- `GET  /api/matrix/feasibility` -> inventory analysis (see below)
- `POST /api/credits/purchase` `{ packId, userId }` -> records revenue
- `POST /api/dev/simulate` -> economics harness, mock mode only

## Feasibility analysis contract

`GET /api/matrix/feasibility` must return:

```ts
{
  ladder: Array<{
    minRevenueUsd: number;
    maxCardValueUsd: number;
    /** Distinct SKUs in stock at or below this rung's ceiling. */
    eligibleSkus: number;
    /** Units in stock in this rung's own band (previous ceiling, this ceiling]. */
    bandUnits: number;
    /** True when the rung adds nothing new: no stock in its own band. */
    dead: boolean;
  }>;
  inventory: {
    totalSkus: number; totalUnits: number;
    totalRetailValueUsd: number;
    medianValueUsd: number;
    /** Value buckets so the operator can see where stock actually sits. */
    histogram: Array<{ upToUsd: number; skus: number; units: number }>;
  };
  warnings: string[];   // human readable, actionable
}
```

Warnings must call out at minimum:
- rungs with no stock in band (ladder step does nothing)
- a bulk band with too few units to sustain expected spin volume
- any single card whose value exceeds the top rung (unreachable stock)

## DB tables

`revenue_events`, `coverage_debits`, `matrix_config` (single row, id = 1).
See `src/lib/db/schema.sql`. Postgres dialect; PGlite locally.

## Hard rules

1. Never release a card above the current rung's `maxCardValueUsd`.
2. Never release a card that would push window gross margin below
   `hardMarginFloorPct`.
3. A spin always returns a card. If nothing is eligible, fall back to the
   cheapest in-stock card rather than failing.
4. Revenue is recorded server-side only. Never trust the client.
