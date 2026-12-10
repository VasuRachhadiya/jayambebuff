"use client";

import React, { useEffect, useState } from "react";
import { Download, Edit3, FileText, Share2, X } from "lucide-react";
import type { ChallanDTO } from "@/lib/types";
import { ChallanPaperPreview } from "./ChallanPaperPreview";
import {
  createChallanPdfBlobUrl,
  downloadChallanPdf,
  shareChallanPdf,
} from "@/lib/pdf/client-actions";
import { getChallanPdfFilename } from "@/lib/pdf/filename";

interface ChallanPreviewModalProps {
  challan: ChallanDTO;
  onClose: () => void;
  onEdit: (challan: ChallanDTO) => void;
  onNotify: (msg: string) => void;
}

export function ChallanPreviewModal({
  challan,
  onClose,
  onEdit,
  onNotify,
}: ChallanPreviewModalProps) {
  const [viewMode, setViewMode] = useState<"paper" | "pdf">("paper");
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let urlToRevoke: string | null = null;
    if (viewMode === "pdf") {
      createChallanPdfBlobUrl(challan)
        .then((url) => {
          urlToRevoke = url;
          setPdfUrl(url);
        })
        .catch(() => {
          setViewMode("paper");
        });
    }
    return () => {
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
    };
  }, [challan, viewMode]);

  const handleDownload = async () => {
    setBusy(true);
    try {
      const filename = await downloadChallanPdf(challan);
      onNotify(`Downloaded ${filename}`);
    } catch {
      onNotify("Failed to generate PDF.");
    } finally {
      setBusy(false);
    }
  };

  const handleShare = async () => {
    setBusy(true);
    try {
      const result = await shareChallanPdf(challan);
      onNotify(result.message);
    } catch {
      onNotify("Failed to share PDF.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs sm:p-4">
      <div className="relative w-full max-w-5xl rounded-none sm:rounded-2xl border-0 sm:border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl h-[100dvh] sm:h-auto sm:max-h-[94dvh] flex flex-col overflow-hidden">
        {/* Top Action Bar */}
        <div className="border-b border-stone-200 dark:border-zinc-800 bg-[#4C1E0D] px-3.5 sm:px-5 py-3 text-white space-y-2.5 sm:space-y-0 sm:flex sm:items-center sm:justify-between sm:gap-3">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <h2 className="text-sm sm:text-lg font-bold truncate">
                {getChallanPdfFilename(challan)}
              </h2>
              <p className="text-xs text-stone-200 truncate">
                Challan No. {challan.challanNo} · {challan.partyName} ·{" "}
                {challan.challanDate}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="sm:hidden shrink-0 rounded-lg p-1.5 text-white/85 hover:bg-white/15 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                setViewMode((m) => (m === "paper" ? "pdf" : "paper"))
              }
              className="hidden md:inline-flex items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" />
              {viewMode === "paper" ? "View Raw PDF" : "View Paper Layout"}
            </button>

            <button
              type="button"
              onClick={() => onEdit(challan)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 px-3 py-2 sm:py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleShare}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-2 sm:py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleDownload}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white text-[#4C1E0D] hover:bg-stone-100 px-3 py-2 sm:py-1.5 text-xs font-bold cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              PDF
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="hidden sm:inline-flex rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Light/Print Canvas Area (always light even in Dark Mode) */}
        <div className="flex-1 overflow-y-auto bg-stone-200 dark:bg-zinc-950 p-2.5 sm:p-6">
          {viewMode === "pdf" && pdfUrl ? (
            <iframe
              src={pdfUrl}
              title={getChallanPdfFilename(challan)}
              className="w-full h-[75vh] rounded-lg bg-white shadow-md border border-stone-300"
            />
          ) : (
            <ChallanPaperPreview challan={challan} />
          )}
        </div>
      </div>
    </div>
  );
}
