import { getDb } from "../db";

/**
 * Credit balances.
 *
 * Authoritative on the server. The client is told a balance but can never set
 * one, and every spin debits through a conditional UPDATE so a player cannot
 * race two spins against a single credit.
 */

export async function getBalance(userId: string): Promise<number> {
  const db = await getDb();
  const { rows } = await db.query<{ balance: number }>(
    `SELECT balance FROM player_credits WHERE user_id = $1`,
    [userId]
  );
  return Number(rows[0]?.balance ?? 0);
}

export async function grantCredits(params: {
  userId: string;
  credits: number;
  /** Price paid per credit. Carried so revenue can be recognised at spin. */
  unitValueUsd?: number;
  reason?: string;
  reference?: string;
}): Promise<number> {
  if (!(params.credits > 0)) return getBalance(params.userId);
  const db = await getDb();
  const unit = params.unitValueUsd ?? 0;
  // Weighted average across packs at different per-credit prices. Exact FIFO
  // would be more precise but the packs are close enough that the extra
  // bookkeeping is not worth the complexity.
  const { rows } = await db.query<{ balance: number }>(
    `INSERT INTO player_credits (user_id, balance, unit_value_usd, updated_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (user_id) DO UPDATE SET
       unit_value_usd = CASE
         WHEN player_credits.balance + EXCLUDED.balance > 0
         THEN (player_credits.balance * player_credits.unit_value_usd
               + EXCLUDED.balance * EXCLUDED.unit_value_usd)
              / (player_credits.balance + EXCLUDED.balance)
         ELSE EXCLUDED.unit_value_usd
       END,
       balance = player_credits.balance + EXCLUDED.balance,
       updated_at = NOW()
     RETURNING balance`,
    [params.userId, params.credits, unit]
  );
  await db.query(
    `INSERT INTO credit_ledger (user_id, delta, reason, reference) VALUES ($1,$2,$3,$4)`,
    [params.userId, params.credits, params.reason ?? "purchase", params.reference ?? null]
  );
  return Number(rows[0]?.balance ?? 0);
}

/**
 * Atomically spend one credit. The `balance >= 1` predicate lives inside the
 * UPDATE, so two concurrent spins cannot both succeed on a single credit.
 */
export async function spendCredit(params: {
  userId: string;
  reference?: string;
}): Promise<{ ok: boolean; balance: number; recognisedUsd: number }> {
  const db = await getDb();
  const { rows } = await db.query<{ balance: number; unit_value_usd: string }>(
    `UPDATE player_credits SET balance = balance - 1, updated_at = NOW()
      WHERE user_id = $1 AND balance >= 1
      RETURNING balance, unit_value_usd`,
    [params.userId]
  );
  if (!rows.length) {
    return { ok: false, balance: await getBalance(params.userId), recognisedUsd: 0 };
  }
  await db.query(
    `INSERT INTO credit_ledger (user_id, delta, reason, reference) VALUES ($1,-1,'spin',$2)`,
    [params.userId, params.reference ?? null]
  );
  return {
    ok: true,
    balance: Number(rows[0].balance),
    recognisedUsd: Number(rows[0].unit_value_usd ?? 0),
  };
}

/** Give a credit back when a spin could not be fulfilled. */
export async function refundCredit(params: {
  userId: string;
  reference?: string;
}): Promise<number> {
  return grantCredits({
    userId: params.userId,
    credits: 1,
    reason: "refund",
    reference: params.reference,
  });
}
