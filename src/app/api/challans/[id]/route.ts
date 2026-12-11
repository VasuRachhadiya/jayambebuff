import { NextRequest, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { getCurrentOwner, verifyCsrf } from "@/lib/auth/session";
import {
  deleteChallan,
  getChallanById,
  updateChallan,
} from "@/lib/db/challans";
import { updateChallanSchema } from "@/lib/validation";
import { getPdfBackupAdapter } from "@/lib/storage/backup-adapter";
import { getChallanPdfFilename } from "@/lib/pdf/filename";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const owner = await getCurrentOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const challan = await getChallanById(id);
  if (!challan) {
    return NextResponse.json({ error: "Challan not found." }, { status: 404 });
  }

  return NextResponse.json({ challan });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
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

  const parsed = updateChallanSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ?? "Invalid challan details.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const { id } = await context.params;
  const startedAt = performance.now();
  try {
    const updated = await updateChallan(id, parsed.data);
    if (!updated) {
      metric("challan.updated", 1, { outcome: "not_found" });
      return NextResponse.json(
        { error: "Challan not found." },
        { status: 404 }
      );
    }

    const backupAdapter = getPdfBackupAdapter();
    if (backupAdapter.isConfigured()) {
      backupAdapter
        .uploadChallanPdf(updated, getChallanPdfFilename(updated))
        .catch((e) => console.error("Backup adapter error:", e));
    }

    metric("challan.updated", 1, { outcome: "success" });
    return NextResponse.json({ challan: updated });
  } catch (err) {
    metric("challan.updated", 1, { outcome: "error" });
    console.error("PATCH /api/challans/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to update delivery challan." },
      { status: 500 }
    );
  } finally {
    metric("challan.update.duration_ms", performance.now() - startedAt);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrf = verifyCsrf(req, true);
  if (!csrf.valid) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }

  const owner = await getCurrentOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  try {
    const existing = await getChallanById(id);
    if (!existing) {
      return NextResponse.json(
        { error: "Challan not found." },
        { status: 404 }
      );
    }

    const deleted = await deleteChallan(id);
    if (!deleted) {
      return NextResponse.json(
        { error: "Challan not found." },
        { status: 404 }
      );
    }

    if (existing.driveFileId) {
      getPdfBackupAdapter()
        .deleteChallanPdf(existing.driveFileId)
        .catch((e) => console.error("Backup adapter delete error:", e));
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/challans/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to delete delivery challan." },
      { status: 500 }
    );
  }
}
