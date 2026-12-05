import { NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getStorageBackend } from "@/lib/storage/backend";
import { getOrSeedAuthDoc } from "@/lib/storage/blob-store";

export async function GET() {
  const backend = getStorageBackend();
  try {
    if (backend === "postgres") {
      const pool = getPool();
      await pool.query("SELECT 1");
      return NextResponse.json({ ok: true, backend: "postgres" });
    }

    await getOrSeedAuthDoc();
    return NextResponse.json({ ok: true, backend });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        backend,
        error: err instanceof Error ? err.message : "Storage check failed",
      },
      { status: 503 }
    );
  }
}
