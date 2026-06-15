import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,  // Fly attaches this automatically
  host: process.env.DB_HOST ?? "localhost",
  port: parseInt(process.env.DB_PORT ?? "5433"),
  database: process.env.DB_NAME ?? "monopolyiq",
  user: process.env.DB_USER ?? "postgres",
  password: process.env.DB_PASSWORD ?? "postgres",
  max: 10,
  idleTimeoutMillis: 30000,
  // Recycle connections every 15 minutes so Fly Proxy doesn't kill them mid-query
  maxLifetimeSeconds: 900,
});

// Without this handler, a terminated idle connection crashes the entire server
pool.on("error", (err) => {
  console.error("[DB] Unexpected pool error (connection recycled by proxy):", err.message);
});

export async function query<T = Record<string, unknown>>(
  sql: string,
  values?: unknown[],
): Promise<T[]> {
  const result = await pool.query(sql, values);
  return result.rows as T[];
}

export async function queryOne<T = Record<string, unknown>>(
  sql: string,
  values?: unknown[],
): Promise<T | null> {
  const rows = await query<T>(sql, values);
  return rows[0] ?? null;
}

export default pool;
