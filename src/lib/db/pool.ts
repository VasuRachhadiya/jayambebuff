import { Pool } from "pg";
import { attachDatabasePool } from "@vercel/functions";

function resolveConnectionString(): string {
  const url =
    process.env.DATABASE_URL_POOLED ??
    process.env.POSTGRES_PRISMA_URL ??
    process.env.POSTGRES_URL ??
    process.env.DATABASE_URL;

  if (!url) {
    throw new Error(
      "Database connection string not configured. Set DATABASE_URL (or POSTGRES_URL / DATABASE_URL_POOLED)."
    );
  }
  return url;
}

declare global {
  var __jabPgPool: Pool | undefined;
}

export function getPool(): Pool {
  if (!globalThis.__jabPgPool) {
    const connectionString = resolveConnectionString();
    const isLocalhost =
      connectionString.includes("localhost") ||
      connectionString.includes("127.0.0.1");

    const pool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 10_000,
      ssl: isLocalhost ? false : { rejectUnauthorized: false },
    });

    attachDatabasePool(pool);
    globalThis.__jabPgPool = pool;
  }

  return globalThis.__jabPgPool;
}
