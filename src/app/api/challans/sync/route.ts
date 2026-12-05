import { NextResponse } from "next/server";
import { getCurrentOwner } from "@/lib/auth/session";
import { getChallansSyncVersion } from "@/lib/db/challans";

export async function GET() {
  const owner = await getCurrentOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const sync = await getChallansSyncVersion();
    return NextResponse.json(sync, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("GET /api/challans/sync error:", err);
    return NextResponse.json(
      { error: "Sync check failed." },
      { status: 500 }
    );
  }
}
