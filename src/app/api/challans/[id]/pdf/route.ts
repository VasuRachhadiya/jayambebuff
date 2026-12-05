import { NextRequest, NextResponse } from "next/server";
import { getCurrentOwner } from "@/lib/auth/session";
import { getChallanById } from "@/lib/db/challans";
import { generateChallanPdfBytes } from "@/lib/pdf/generate-challan-pdf";
import { getChallanPdfFilename } from "@/lib/pdf/filename";

export async function GET(
  req: NextRequest,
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

  try {
    const pdfBytes = await generateChallanPdfBytes(challan);
    const filename = getChallanPdfFilename(challan);
    const disposition =
      req.nextUrl.searchParams.get("disposition") === "inline"
        ? "inline"
        : "attachment";

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("GET /api/challans/[id]/pdf error:", err);
    return NextResponse.json(
      { error: "Failed to generate PDF." },
      { status: 500 }
    );
  }
}
