import crypto from "crypto";
import bcrypt from "bcryptjs";
import { getPool } from "./pool";

declare global {
  var __jabDbInitPromise: Promise<void> | undefined;
}

const INITIAL_OWNER_USERNAME = "Vasu";
const INITIAL_OWNER_TEMP_PASS = "Vasu@1234";

async function runSchemaAndSeed(): Promise<void> {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS owners (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        user_agent TEXT,
        device_label TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        revoked_at TIMESTAMPTZ
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_owner_id ON sessions(owner_id);

      CREATE SEQUENCE IF NOT EXISTS challan_no_seq
        START WITH 1
        INCREMENT BY 1
        NO MINVALUE
        NO MAXVALUE
        CACHE 1;

      CREATE TABLE IF NOT EXISTS challans (
        id TEXT PRIMARY KEY,
        challan_no INTEGER NOT NULL UNIQUE DEFAULT nextval('challan_no_seq'),
        challan_date TEXT NOT NULL,
        party_name TEXT NOT NULL,
        party_address TEXT NOT NULL,
        vehicle_number TEXT NOT NULL,
        party_challan_no TEXT NOT NULL,
        total_quantity INTEGER NOT NULL DEFAULT 0,
        drive_file_id TEXT,
        drive_synced_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_challans_no_desc ON challans(challan_no DESC);
      CREATE INDEX IF NOT EXISTS idx_challans_party_name ON challans(party_name);
      CREATE INDEX IF NOT EXISTS idx_challans_date ON challans(challan_date);

      CREATE TABLE IF NOT EXISTS challan_items (
        id TEXT PRIMARY KEY,
        challan_id TEXT NOT NULL REFERENCES challans(id) ON DELETE CASCADE,
        row_index INTEGER NOT NULL,
        item_name TEXT NOT NULL,
        item_description TEXT NOT NULL DEFAULT '',
        pc_no TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        UNIQUE(challan_id, row_index)
      );
    `);

    // Ensure sequence stays ahead of any existing rows
    await client.query(`
      SELECT setval(
        'challan_no_seq',
        GREATEST(COALESCE((SELECT MAX(challan_no) FROM challans), 0), 1),
        EXISTS(SELECT 1 FROM challans)
      );
    `);

    // Enable Supabase Realtime publication if running on Supabase Postgres
    await client.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
          BEGIN
            ALTER PUBLICATION supabase_realtime ADD TABLE challans;
          EXCEPTION WHEN duplicate_object THEN NULL;
          END;
          BEGIN
            ALTER PUBLICATION supabase_realtime ADD TABLE challan_items;
          EXCEPTION WHEN duplicate_object THEN NULL;
          END;
        END IF;
      END $$;
    `);

    // Seed single owner account only when zero owners exist
    const { rows } = await client.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM owners"
    );
    if (Number(rows[0]?.count ?? "0") === 0) {
      const passwordHash = await bcrypt.hash(INITIAL_OWNER_TEMP_PASS, 12);
      await client.query(
        `INSERT INTO owners (id, username, password_hash)
         VALUES ($1, $2, $3)
         ON CONFLICT (username) DO NOTHING`,
        [crypto.randomUUID(), INITIAL_OWNER_USERNAME, passwordHash]
      );
    }
  } finally {
    client.release();
  }
}

export async function ensureDatabaseInitialized(): Promise<void> {
  if (!globalThis.__jabDbInitPromise) {
    globalThis.__jabDbInitPromise = runSchemaAndSeed().catch((err) => {
      globalThis.__jabDbInitPromise = undefined;
      throw err;
    });
  }
  await globalThis.__jabDbInitPromise;
}
