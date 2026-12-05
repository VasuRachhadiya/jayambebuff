"use client";

import type { ChallanDTO } from "@/lib/types";
import { generateChallanPdfBytes } from "./generate-challan-pdf";
import { getChallanPdfFilename } from "./filename";

function triggerBrowserDownload(bytes: Uint8Array, filename: string): void {
  const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadChallanPdf(challan: ChallanDTO): Promise<string> {
  const bytes = await generateChallanPdfBytes(challan);
  const filename = getChallanPdfFilename(challan);
  triggerBrowserDownload(bytes, filename);
  return filename;
}

export async function createChallanPdfBlobUrl(
  challan: ChallanDTO
): Promise<string> {
  const bytes = await generateChallanPdfBytes(challan);
  const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
  return URL.createObjectURL(blob);
}

export async function shareChallanPdf(
  challan: ChallanDTO
): Promise<{ method: "web-share" | "fallback"; message: string }> {
  const bytes = await generateChallanPdfBytes(challan);
  const filename = getChallanPdfFilename(challan);
  const pdfFile = new File([new Uint8Array(bytes)], filename, {
    type: "application/pdf",
  });

  const shareText = `JAY AMBE BUFF (JOB WORK)\nDelivery Challan No. ${challan.challanNo}\nDate: ${challan.challanDate}\nParty: ${challan.partyName}\nParty Challan: ${challan.partyChallanNo}\nTotal Qty: ${challan.totalQuantity}`;

  // Use native Web Share API with file attachment when supported (mobile WhatsApp, etc.)
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function"
  ) {
    try {
      if (navigator.canShare({ files: [pdfFile] })) {
        await navigator.share({
          title: filename.replace(".pdf", ""),
          text: shareText,
          files: [pdfFile],
        });
        return {
          method: "web-share",
          message: `Shared ${filename} successfully.`,
        };
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return {
          method: "web-share",
          message: "Share cancelled.",
        };
      }
      // Fall through to graceful desktop fallback
    }
  }

  // Graceful fallback for unsupported desktop browsers: download PDF + open WhatsApp share link
  triggerBrowserDownload(bytes, filename);
  const waUrl = `https://wa.me/?text=${encodeURIComponent(
    `${shareText}\n\n(Please attach the downloaded PDF: ${filename})`
  )}`;
  window.open(waUrl, "_blank", "noopener,noreferrer");

  return {
    method: "fallback",
    message: `Downloaded ${filename} and opened WhatsApp Web. Attach the PDF in your chat.`,
  };
}
