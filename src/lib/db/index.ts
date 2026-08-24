import fs from "node:fs";
import path from "node:path";

export interface Db {
  query<T = any>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  /**
   * Run a function inside a single transaction on one dedicated connection.
   * Required for check-and-write sequences: with a pool, plain query() calls
   * can land on different connections and BEGIN would not bracket them.
   */
  withTx<T>(fn: (tx: { query: Db["query"] }) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

let dbPromise: Promise<Db> | null = null;

/**
 * Postgres in production, PGlite (Postgres compiled to WASM) in development.
 * Same SQL dialect either way, so dev never diverges from prod.
 */
async function create(): Promise<Db> {
  const url = process.env.DATABASE_URL;

  if (url) {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: url, max: 10 });
    const db: Db = {
      query: async (sql, params) => {
        const r = await pool.query(sql, params as any[]);
        return { rows: r.rows as any[] };
      },
      withTx: async (fn) => {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const out = await fn({
            query: async (sql, params) => {
              const r = await client.query(sql, params as any[]);
              return { rows: r.rows as any[] };
            },
          });
          await client.query("COMMIT");
          return out;
        } catch (e) {
          await client.query("ROLLBACK").catch(() => {});
          throw e;
        } finally {
          client.release();
        }
      },
      close: () => pool.end(),
    };
    await migrate(db);
    return db;
  }

  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR ?? path.join(process.cwd(), ".pglite");
  fs.mkdirSync(dir, { recursive: true });
  const lite = new PGlite(dir);
  const q = async (sql: string, params?: unknown[]) => {
    const r = await lite.query(sql, params as any[]);
    return { rows: (r.rows ?? []) as any[] };
  };
  // PGlite is a single connection, so plain BEGIN/COMMIT already brackets
  // correctly. Serialised behind a promise chain so nested calls cannot overlap.
  let chain: Promise<unknown> = Promise.resolve();
  const db: Db = {
    query: q,
    withTx: async (fn) => {
      const run = chain.then(async () => {
        await q("BEGIN");
        try {
          const out = await fn({ query: q as Db["query"] });
          await q("COMMIT");
          return out;
        } catch (e) {
          await q("ROLLBACK").catch(() => {});
          throw e;
        }
      });
      chain = run.catch(() => {});
      return run as Promise<any>;
    },
    close: () => lite.close(),
  };
  await migrate(db);
  return db;
}

async function migrate(db: Db) {
  const file = path.join(process.cwd(), "src/lib/db/schema.sql");
  const sql = fs.readFileSync(file, "utf8");
  // PGlite runs one statement per call; split on semicolons at line ends.
  for (const stmt of sql.split(/;\s*$/m).map((s) => s.trim()).filter(Boolean)) {
    await db.query(stmt);
  }
}

export function getDb(): Promise<Db> {
  if (!dbPromise) dbPromise = create();
  return dbPromise;
}
