import { NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";

export async function GET() {
  try {
    const pool = getPool();
    await pool.query("SELECT 1");
    return NextResponse.json({ ok: true, database: "connected" });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        database: "disconnected",
        error: err instanceof Error ? err.message : "Database check failed",
      },
      { status: 503 }
    );
  }
}
