-- Reservation ledger. Shopify inventory is the source of truth for what is
-- available; this table records what the arcade is holding and why, so an
-- abandoned spin can be released and every claim can be audited.

CREATE TABLE IF NOT EXISTS spins (
  id                TEXT PRIMARY KEY,
  idempotency_key   TEXT UNIQUE NOT NULL,
  user_id           TEXT NOT NULL,
  machine_id        TEXT NOT NULL,
  status            TEXT NOT NULL,           -- claiming|claimed|committed|abandoned|exhausted
  card_id           TEXT,
  card_json         TEXT,
  attempts          INTEGER NOT NULL DEFAULT 0,
  held_quantity     INTEGER,                 -- qty AFTER our decrement, for release CAS
  shopify_order_id  TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  claimed_at        TIMESTAMPTZ,
  committed_at      TIMESTAMPTZ,
  expires_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS spins_status_expiry ON spins (status, expires_at);
CREATE INDEX IF NOT EXISTS spins_user ON spins (user_id);

-- Every CAS attempt, won or lost. This is the evidence trail when inventory
-- and the game disagree.
CREATE TABLE IF NOT EXISTS claim_attempts (
  id          BIGSERIAL PRIMARY KEY,
  spin_id     TEXT NOT NULL,
  card_id     TEXT NOT NULL,
  outcome     TEXT NOT NULL,                 -- won|stale|out_of_stock|error
  detail      TEXT,
  at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS claim_attempts_spin ON claim_attempts (spin_id);

-- Storefront sales seen via webhook, used to invalidate in-flight candidates
-- and to reconcile.
CREATE TABLE IF NOT EXISTS external_sales (
  id           BIGSERIAL PRIMARY KEY,
  card_id      TEXT NOT NULL,
  order_id     TEXT,
  seen_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS external_sales_card ON external_sales (card_id, seen_at);

-- ===========================================================================
-- Release matrix
--
-- Card eligibility is gated on money the STORE has taken in, not on what any
-- individual player spent. Credit revenue accumulates in a rolling window;
-- releasing a card above the bulk band debits coverage from that same pool.
-- ===========================================================================

CREATE TABLE IF NOT EXISTS revenue_events (
  id          BIGSERIAL PRIMARY KEY,
  kind        TEXT NOT NULL,              -- credit_purchase
  amount_usd  NUMERIC(12,2) NOT NULL,
  user_id     TEXT,
  reference   TEXT,
  at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS revenue_events_at ON revenue_events (at DESC);

-- Coverage consumed when a gated card is handed out. Ages out of the window
-- alongside the revenue that funded it, so the two never drift apart.
CREATE TABLE IF NOT EXISTS coverage_debits (
  id          BIGSERIAL PRIMARY KEY,
  spin_id     TEXT,
  card_id     TEXT NOT NULL,
  card_value  NUMERIC(12,2) NOT NULL,
  debit_usd   NUMERIC(12,2) NOT NULL,
  multiplier  NUMERIC(6,2) NOT NULL,
  user_id     TEXT,
  at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS coverage_debits_at ON coverage_debits (at DESC);

-- Single-row settings so the matrix is tunable without a redeploy.
--
-- The ladder replaces a single percentage. A flat percentage is wrong at both
-- ends: 10 percent of $1,000 is a $100 card, which is far too generous on a
-- thin day, while 10 percent of $100,000 is needlessly timid. A ladder lets the
-- operator hold small windows very tight and open up only once volume is real.
CREATE TABLE IF NOT EXISTS matrix_config (
  id                    INTEGER PRIMARY KEY DEFAULT 1,
  window_minutes        INTEGER NOT NULL DEFAULT 60,
  ladder                TEXT NOT NULL DEFAULT
    '[{"minRevenueUsd":0,"maxCardValueUsd":5},{"minRevenueUsd":250,"maxCardValueUsd":10},{"minRevenueUsd":500,"maxCardValueUsd":15},{"minRevenueUsd":1000,"maxCardValueUsd":20},{"minRevenueUsd":2500,"maxCardValueUsd":45},{"minRevenueUsd":5000,"maxCardValueUsd":90},{"minRevenueUsd":10000,"maxCardValueUsd":185},{"minRevenueUsd":25000,"maxCardValueUsd":450},{"minRevenueUsd":50000,"maxCardValueUsd":900}]',
  coverage_multiplier   NUMERIC(6,2) NOT NULL DEFAULT 10,
  ceiling_mode          TEXT NOT NULL DEFAULT 'debit',   -- debit|reset
  bulk_band_usd         NUMERIC(12,2) NOT NULL DEFAULT 2.00,
  premium_attempt_rate  NUMERIC(5,4) NOT NULL DEFAULT 0.04,
  -- Payout may never push window gross margin below this.
  hard_margin_floor_pct NUMERIC(5,2) NOT NULL DEFAULT 70,
  jackpot_enabled       BOOLEAN NOT NULL DEFAULT FALSE,
  jackpot_share_pct     NUMERIC(5,2) NOT NULL DEFAULT 30,
  per_player_cooldown_m INTEGER NOT NULL DEFAULT 0,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT matrix_config_single CHECK (id = 1)
);

INSERT INTO matrix_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Jackpot payouts are tracked apart from routine premium debits so the reserve
-- can accumulate without routine rares draining it.
CREATE TABLE IF NOT EXISTS jackpot_releases (
  id          BIGSERIAL PRIMARY KEY,
  spin_id     TEXT,
  card_id     TEXT NOT NULL,
  card_value  NUMERIC(12,2) NOT NULL,
  reserve_at_release NUMERIC(12,2) NOT NULL,
  user_id     TEXT,
  at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS jackpot_releases_at ON jackpot_releases (at DESC);

-- ===========================================================================
-- Server-side credit ledger
--
-- Credits used to live in localStorage, which meant a player could mint their
-- own spins by editing a JSON blob. Balance is now authoritative here and the
-- client is only ever told a number it cannot change.
-- ===========================================================================

CREATE TABLE IF NOT EXISTS player_credits (
  user_id     TEXT PRIMARY KEY,
  balance     INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Append-only audit of every credit movement.
CREATE TABLE IF NOT EXISTS credit_ledger (
  id        BIGSERIAL PRIMARY KEY,
  user_id   TEXT NOT NULL,
  delta     INTEGER NOT NULL,
  reason    TEXT NOT NULL,          -- purchase|spin|refund|grant
  reference TEXT,
  at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS credit_ledger_user ON credit_ledger (user_id, at DESC);

-- ===========================================================================
-- Blacklist
--
-- Cards held back from the arcade, typically because they are earmarked for a
-- convention table or physical storefront. They stay listed and sellable on
-- Shopify; they simply cannot be won from a machine.
-- ===========================================================================

CREATE TABLE IF NOT EXISTS blacklist_cards (
  card_id     TEXT PRIMARY KEY,
  card_name   TEXT,
  card_value  NUMERIC(12,2),
  reason      TEXT,
  added_by    TEXT,
  added_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Rule-based exclusions, so a merchant can hold back a whole batch by tagging
-- it in Shopify rather than ticking hundreds of boxes here.
CREATE TABLE IF NOT EXISTS blacklist_rules (
  id          BIGSERIAL PRIMARY KEY,
  kind        TEXT NOT NULL,          -- tag | min_value | sku_prefix
  value       TEXT NOT NULL,
  reason      TEXT,
  enabled     BOOLEAN NOT NULL DEFAULT TRUE,
  added_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Profit multiple replaces a bare margin percentage as the primary control.
-- Operators think in "I must clear Nx the card's value", not "88.9% margin".
ALTER TABLE matrix_config ADD COLUMN IF NOT EXISTS target_profit_multiple NUMERIC(6,2) NOT NULL DEFAULT 8;

-- Credits are a liability until spent, so each one carries the price paid for
-- it. Revenue is recognised when a spin consumes a credit, not when it is sold.
ALTER TABLE player_credits ADD COLUMN IF NOT EXISTS unit_value_usd NUMERIC(12,4) NOT NULL DEFAULT 0;

-- ===========================================================================
-- Chase card
--
-- A hand picked card featured on a machine's page. It is held out of ordinary
-- pulls and funded from the rare pool, so it can only come out once the matrix
-- would allow a card of its value. Players are shown the prize, never the
-- thresholds behind it.
-- ===========================================================================

CREATE TABLE IF NOT EXISTS chase_cards (
  machine_id   TEXT PRIMARY KEY,
  enabled      BOOLEAN NOT NULL DEFAULT FALSE,
  card_id      TEXT,
  card_name    TEXT,
  card_image   TEXT,
  card_value   NUMERIC(12,2),
  card_set     TEXT,
  period       TEXT NOT NULL DEFAULT 'week',   -- day | week | month
  starts_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at      TIMESTAMPTZ,
  claimed_at   TIMESTAMPTZ,
  claimed_by   TEXT,
  claimed_spin TEXT,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Chase card funding. The chase IS the grail: a hand picked card with its own
-- escrow jar, carved out of spin revenue rather than sharing the rolling pool.
-- Target is full market value times a coverage multiple, default 2, so the shop
-- can replace the card twice over before it goes out.
ALTER TABLE chase_cards ADD COLUMN IF NOT EXISTS coverage_multiple NUMERIC(6,2) NOT NULL DEFAULT 2;
ALTER TABLE chase_cards ADD COLUMN IF NOT EXISTS fund_share_pct NUMERIC(5,2) NOT NULL DEFAULT 10;
ALTER TABLE chase_cards ADD COLUMN IF NOT EXISTS show_progress BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE chase_cards ADD COLUMN IF NOT EXISTS fund_usd NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE chase_cards ADD COLUMN IF NOT EXISTS seed_usd NUMERIC(14,2) NOT NULL DEFAULT 0;

-- Above this card value the ladder stops being consulted and the ceiling is
-- pool / coverage. The table stays only where hand tuning is wanted.
ALTER TABLE matrix_config ADD COLUMN IF NOT EXISTS ladder_handoff_usd NUMERIC(12,2) NOT NULL DEFAULT 50;

-- Auto chase: with nothing scheduled, the jar keeps filling and picks the best
-- card it can afford straight from stock, so inventory churns on its own.
ALTER TABLE chase_cards ADD COLUMN IF NOT EXISTS auto_enabled BOOLEAN NOT NULL DEFAULT TRUE;

-- Age gate. At high volume the jar fills in minutes, so a weekly chase would be
-- claimed in the first half hour. This holds it back until a share of the
-- period has passed. Never shown to players: a published window would just
-- move the load spike rather than remove it.
ALTER TABLE chase_cards ADD COLUMN IF NOT EXISTS min_age_pct NUMERIC(5,2) NOT NULL DEFAULT 60;

-- Auto churn selection controls.
-- Ceiling: the card auto churn may feature is capped at a share of revenue in
-- the rolling window, so a quiet hour cannot put a $5k card on the board just
-- because it happens to be in stock.
ALTER TABLE chase_cards ADD COLUMN IF NOT EXISTS auto_ceiling_pct NUMERIC(5,2) NOT NULL DEFAULT 50;
-- Weights by printed rarity, so price is not the only selection criterion.
ALTER TABLE chase_cards ADD COLUMN IF NOT EXISTS rarity_weights TEXT;

-- Auto churn picks a target card and keeps it on the board until the jar can
-- pay for it. The card IS the revenue goal, so it must survive a quiet hour
-- rather than vanishing when window revenue dips.
ALTER TABLE chase_cards ADD COLUMN IF NOT EXISTS auto_selected BOOLEAN NOT NULL DEFAULT FALSE;
-- Floor under the selection ceiling, so a cold start still features something
-- worth playing for instead of nothing.
ALTER TABLE chase_cards ADD COLUMN IF NOT EXISTS min_revenue_goal_usd NUMERIC(12,2) NOT NULL DEFAULT 500;

-- Bias the featured pick toward the top of the allowed band. Quantity and
-- rarity alone cluster the chase card at a few dollars, which is fine for
-- churning bulk but makes a poor headline.
ALTER TABLE chase_cards ADD COLUMN IF NOT EXISTS auto_value_bias NUMERIC(5,2) NOT NULL DEFAULT 1.5;

-- Rate limiting. The pool is shared and drops the moment a good card goes out,
-- so the first click after a rush has the best odds. Without a limit that
-- rewards a script over a person.
CREATE TABLE IF NOT EXISTS spin_rate (
  user_id   TEXT NOT NULL,
  at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS spin_rate_user_at ON spin_rate (user_id, at DESC);

-- Which number the thresholds are measured against. Buying bulk at a third of
-- market means 10x on market is really 30x on cost, so the choice matters.
ALTER TABLE matrix_config ADD COLUMN IF NOT EXISTS value_basis TEXT NOT NULL DEFAULT 'market';
