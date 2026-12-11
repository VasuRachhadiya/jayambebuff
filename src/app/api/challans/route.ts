import { NextRequest, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { getCurrentOwner, verifyCsrf } from "@/lib/auth/session";
import {
  createChallan,
  getChallanSuggestions,
  getChallansSyncVersion,
  getNextChallanNumberPreview,
  listChallans,
} from "@/lib/db/challans";
import { createChallanSchema } from "@/lib/validation";
import { getPdfBackupAdapter } from "@/lib/storage/backup-adapter";
import { getChallanPdfFilename } from "@/lib/pdf/filename";

export async function GET(req: NextRequest) {
  const owner = await getCurrentOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const search = req.nextUrl.searchParams.get("search") ?? undefined;
    const date = req.nextUrl.searchParams.get("date") ?? undefined;

    const [challans, suggestions, nextChallanNoPreview, sync] =
      await Promise.all([
        listChallans({ search, date }),
        getChallanSuggestions(),
        getNextChallanNumberPreview(),
        getChallansSyncVersion(),
      ]);

    return NextResponse.json({
      challans,
      suggestions,
      nextChallanNoPreview,
      sync,
    });
  } catch (err) {
    console.error("GET /api/challans error:", err);
    return NextResponse.json(
      { error: "Failed to load delivery challans." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const csrf = verifyCsrf(req, true);
  if (!csrf.valid) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }

  const owner = await getCurrentOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = createChallanSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ?? "Invalid challan details.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const startedAt = performance.now();
  try {
    const challan = await createChallan(parsed.data);

    // Non-blocking storage adapter hook for future Google Drive PDF backup
    const backupAdapter = getPdfBackupAdapter();
    if (backupAdapter.isConfigured()) {
      backupAdapter
        .uploadChallanPdf(challan, getChallanPdfFilename(challan))
        .catch((e) => console.error("Backup adapter error:", e));
    }

    metric("challan.created", 1, { outcome: "success" });
    return NextResponse.json({ challan }, { status: 201 });
  } catch (err) {
    metric("challan.created", 1, { outcome: "error" });
    console.error("POST /api/challans error:", err);
    return NextResponse.json(
      { error: "Failed to create delivery challan." },
      { status: 500 }
    );
  } finally {
    metric("challan.create.duration_ms", performance.now() - startedAt);
  }
}
