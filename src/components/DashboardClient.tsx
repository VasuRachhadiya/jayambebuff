"use client";

import React, { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  LogOut,
  Package,
  RefreshCw,
  Search,
  Settings,
  Share2,
  Wifi,
  X,
} from "lucide-react";
import type { ChallanDTO, ChallanSuggestions } from "@/lib/types";
import { useRealtimeChallans } from "@/hooks/useRealtimeChallans";
import { apiFetch } from "@/lib/client-api";
import {
  downloadChallanPdf,
  shareChallanPdf,
} from "@/lib/pdf/client-actions";
import { ThemeToggle } from "./ThemeToggle";
import { ChallanFormModal } from "./ChallanFormModal";
import { ChallanPreviewModal } from "./ChallanPreviewModal";

interface DashboardClientProps {
  ownerUsername: string;
  initialChallans: ChallanDTO[];
  initialSuggestions: ChallanSuggestions;
  initialNextChallanNoPreview: number;
  initialSync: {
    count: number;
    latestUpdatedAt: string | null;
    maxChallanNo: number;
  };
}

function isoDateToDDMMYYYY(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const [y, m, d] = iso.split("-");
  return `${d}-${m}-${y}`;
}

export function DashboardClient({
  ownerUsername,
  initialChallans,
  initialSuggestions,
  initialNextChallanNoPreview,
  initialSync,
}: DashboardClientProps) {
  const router = useRouter();
  const [challans, setChallans] = useState<ChallanDTO[]>(initialChallans);
  const [suggestions, setSuggestions] =
    useState<ChallanSuggestions>(initialSuggestions);
  const [nextChallanNoPreview, setNextChallanNoPreview] = useState(
    initialNextChallanNoPreview
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [dateFilterIso, setDateFilterIso] = useState("");
  const [formState, setFormState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    challan: ChallanDTO | null;
  }>({ open: false, mode: "create", challan: null });

  const [previewChallan, setPreviewChallan] = useState<ChallanDTO | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  const refreshChallans = useCallback(async () => {
    try {
      const data = await apiFetch<{
        challans: ChallanDTO[];
        suggestions: ChallanSuggestions;
        nextChallanNoPreview: number;
        sync: {
          count: number;
          latestUpdatedAt: string | null;
          maxChallanNo: number;
        };
      }>("/api/challans");

      setChallans(data.challans);
      setSuggestions(data.suggestions);
      setNextChallanNoPreview(data.nextChallanNoPreview);
      return data.sync;
    } catch {
      return null;
    }
  }, []);

  const { syncStatus, updateKnownSignature, broadcastLocalChange } =
    useRealtimeChallans(async () => {
      await refreshChallans();
    }, initialSync);

  const dateFilterFormatted = useMemo(
    () => isoDateToDDMMYYYY(dateFilterIso),
    [dateFilterIso]
  );

  const filteredChallans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return challans.filter((c) => {
      if (dateFilterFormatted && c.challanDate !== dateFilterFormatted) {
        return false;
      }
      if (!q) return true;
      return (
        String(c.challanNo).includes(q) ||
        c.partyName.toLowerCase().includes(q) ||
        c.partyChallanNo.toLowerCase().includes(q) ||
        c.vehicleNumber.toLowerCase().includes(q) ||
        c.challanDate.toLowerCase().includes(q)
      );
    });
  }, [challans, searchQuery, dateFilterFormatted]);

  const stats = useMemo(() => {
    const nowParts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).formatToParts(new Date());
    const todayStr = `${nowParts.find((p) => p.type === "day")?.value}-${nowParts.find((p) => p.type === "month")?.value}-${nowParts.find((p) => p.type === "year")?.value}`;

    const todayCount = challans.filter(
      (c) => c.challanDate === todayStr
    ).length;
    const totalUnits = challans.reduce((s, c) => s + c.totalQuantity, 0);
    const latestNo = challans[0]?.challanNo ?? 0;

    return {
      totalChallans: challans.length,
      todayCount,
      totalUnits,
      latestNo,
    };
  }, [challans]);

  const handleSaved = async (
    saved: ChallanDTO,
    action: "created" | "updated"
  ) => {
    setFormState({ open: false, mode: "create", challan: null });
    const sync = await refreshChallans();
    if (sync) updateKnownSignature(sync);
    broadcastLocalChange();
    showToast(
      action === "created"
        ? `Delivery Challan #${saved.challanNo} created.`
        : `Delivery Challan #${saved.challanNo} updated.`
    );
  };

  const handleDeleted = async () => {
    setFormState({ open: false, mode: "create", challan: null });
    const sync = await refreshChallans();
    if (sync) updateKnownSignature(sync);
    broadcastLocalChange();
    showToast("Challan deleted.");
  };

  const handleDownload = async (challan: ChallanDTO) => {
    setBusyId(challan.id);
    try {
      const filename = await downloadChallanPdf(challan);
      showToast(`Downloaded ${filename}`);
    } catch {
      showToast("Failed to generate PDF.");
    } finally {
      setBusyId(null);
    }
  };

  const handleShare = async (challan: ChallanDTO) => {
    setBusyId(challan.id);
    try {
      const result = await shareChallanPdf(challan);
      showToast(result.message);
    } catch {
      showToast("Could not share PDF.");
    } finally {
      setBusyId(null);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // proceed to login page anyway
    }
    router.replace("/login");
    router.refresh();
  };

  return (
    <div className="min-h-screen flex flex-col bg-stone-50 dark:bg-zinc-950">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-30 border-b border-stone-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-[#4C1E0D] text-white font-bold text-xs sm:text-sm shadow-sm">
                JAB
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-sm sm:text-lg font-bold tracking-tight text-stone-900 dark:text-zinc-100 truncate">
                    JAY AMBE BUFF <span className="hidden sm:inline">(JOB WORK)</span>
                  </h1>
                  <span
                    title="Real-time multi-device sync active"
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 px-2 py-0.5 text-[10px] sm:text-[11px] font-medium text-emerald-700 dark:text-emerald-300 shrink-0"
                  >
                    {syncStatus === "syncing" ? (
                      <RefreshCw className="h-3 w-3 animate-spin" />
                    ) : (
                      <Wifi className="h-3 w-3" />
                    )}
                    {syncStatus === "realtime"
                      ? "Realtime"
                      : syncStatus === "syncing"
                        ? "Syncing..."
                        : "Live"}
                  </span>
                </div>
                <p className="text-xs text-stone-500 dark:text-zinc-400 truncate">
                  Signed in as{" "}
                  <span className="font-semibold text-stone-700 dark:text-zinc-200">
                    {ownerUsername}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex sm:hidden items-center gap-1.5 shrink-0">
              <Link
                href="/settings"
                aria-label="Account Settings"
                className="inline-flex items-center justify-center rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-2 text-stone-700 dark:text-zinc-200"
              >
                <Settings className="h-4 w-4" />
              </Link>
              <ThemeToggle />
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                aria-label="Log Out"
                className="inline-flex items-center justify-center rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-2 text-red-600 dark:text-red-400 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setFormState({ open: true, mode: "create", challan: null })
              }
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#4C1E0D] hover:bg-[#642812] px-4 py-2.5 sm:py-2 text-sm font-semibold text-white shadow-sm transition-colors cursor-pointer"
            >
              <FilePlus2 className="h-4 w-4" />
              Add Challan
            </button>

            <div className="hidden sm:flex items-center gap-2">
              <Link
                href="/settings"
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm font-medium text-stone-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <Settings className="h-4 w-4" />
                <span>Account</span>
              </Link>

              <ThemeToggle />

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>Log Out</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-6">
        {/* Quick Metrics */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 sm:p-4">
            <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
              Total Challans
            </div>
            <div className="mt-1 text-xl sm:text-2xl font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
              {stats.totalChallans}
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 sm:p-4">
            <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
              Created Today
            </div>
            <div className="mt-1 text-xl sm:text-2xl font-bold text-[#4C1E0D] dark:text-amber-400 tabular-nums">
              {stats.todayCount}
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 sm:p-4">
            <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
              Total Quantity
            </div>
            <div className="mt-1 text-xl sm:text-2xl font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
              {stats.totalUnits.toLocaleString("en-IN")}
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 sm:p-4">
            <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
              Latest Challan No.
            </div>
            <div className="mt-1 text-xl sm:text-2xl font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
              {stats.latestNo > 0 ? `#${stats.latestNo}` : "—"}
            </div>
          </div>
        </section>

        {/* Search & Date Filter Bar */}
        <section className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 sm:p-4">
          <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Challan No., Party Name, Date"
                className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 pl-9 pr-9 py-2 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 focus:border-[#4C1E0D] dark:focus:border-amber-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:flex-none">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400 pointer-events-none" />
                <input
                  type="date"
                  value={dateFilterIso}
                  onChange={(e) => setDateFilterIso(e.target.value)}
                  aria-label="Filter by date"
                  className="w-full sm:w-auto rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 pl-9 pr-3 py-2 text-sm text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] dark:focus:border-amber-500 focus:outline-none"
                />
              </div>
              {dateFilterIso && (
                <button
                  type="button"
                  onClick={() => setDateFilterIso("")}
                  className="shrink-0 rounded-lg border border-stone-200 dark:border-zinc-700 px-2.5 py-2 text-xs font-medium text-stone-600 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Clear Date
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Empty State or Challans List */}
        {filteredChallans.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-10 text-center">
            <FileSpreadsheet className="h-10 w-10 mx-auto text-stone-400 dark:text-zinc-500 mb-3" />
            <h2 className="text-base font-bold text-stone-800 dark:text-zinc-100">
              {challans.length === 0
                ? "No Delivery Challans Yet"
                : "No Matching Challans Found"}
            </h2>
            <p className="text-sm text-stone-500 dark:text-zinc-400 mt-1 max-w-md mx-auto">
              {challans.length === 0
                ? "Create your first Delivery Challan to generate exact A4 print-ready PDFs and sync across all your devices."
                : "Try clearing your search query or date filter."}
            </p>
            {challans.length === 0 && (
              <button
                type="button"
                onClick={() =>
                  setFormState({ open: true, mode: "create", challan: null })
                }
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#4C1E0D] hover:bg-[#642812] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
              >
                <FilePlus2 className="h-4 w-4" />
                Add First Challan
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden shadow-xs">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/70 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-zinc-400">
                    <th className="py-3.5 px-4">Challan No.</th>
                    <th className="py-3.5 px-4">Date</th>
                    <th className="py-3.5 px-4">Party Name</th>
                    <th className="py-3.5 px-4">Party Challan</th>
                    <th className="py-3.5 px-4">Vehicle</th>
                    <th className="py-3.5 px-4 text-right">Items / Qty</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-zinc-800/80 text-sm">
                  {filteredChallans.map((c) => (
                    <tr
                      key={c.id}
                      className="hover:bg-stone-50/80 dark:hover:bg-zinc-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-4 font-bold text-[#4C1E0D] dark:text-amber-400 whitespace-nowrap">
                        #{c.challanNo}
                      </td>
                      <td className="py-3.5 px-4 text-stone-600 dark:text-zinc-300 whitespace-nowrap tabular-nums">
                        {c.challanDate}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-stone-900 dark:text-zinc-100">
                          {c.partyName}
                        </div>
                        <div className="text-xs text-stone-500 dark:text-zinc-400 line-clamp-1 max-w-xs">
                          {c.partyAddress}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-stone-700 dark:text-zinc-300 whitespace-nowrap">
                        {c.partyChallanNo}
                      </td>
                      <td className="py-3.5 px-4 text-stone-700 dark:text-zinc-300 whitespace-nowrap">
                        {c.vehicleNumber}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
                          {c.totalQuantity}
                        </div>
                        <div className="text-xs text-stone-500 dark:text-zinc-400">
                          {c.items.length}{" "}
                          {c.items.length === 1 ? "item" : "items"}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewChallan(c)}
                            title="Preview Challan"
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 dark:border-zinc-700 px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Preview
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setFormState({
                                open: true,
                                mode: "edit",
                                challan: c,
                              })
                            }
                            title="Edit Challan"
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 dark:border-zinc-700 px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>

                          <button
                            type="button"
                            disabled={busyId === c.id}
                            onClick={() => handleShare(c)}
                            title="Share PDF"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                            Share
                          </button>

                          <button
                            type="button"
                            disabled={busyId === c.id}
                            onClick={() => handleDownload(c)}
                            title="Download PDF"
                            className="inline-flex items-center gap-1 rounded-lg bg-[#4C1E0D] hover:bg-[#642812] px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5" />
                            PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:hidden gap-4">
              {filteredChallans.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-flex items-center rounded-md bg-[#4C1E0D]/10 dark:bg-amber-500/15 px-2 py-0.5 text-xs font-bold text-[#4C1E0D] dark:text-amber-400">
                        Challan No. {c.challanNo}
                      </span>
                      <h3 className="mt-1.5 text-base font-bold text-stone-900 dark:text-zinc-100">
                        {c.partyName}
                      </h3>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                        {c.challanDate}
                      </div>
                      <div className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-stone-800 dark:text-zinc-200">
                        <Package className="h-3.5 w-3.5" />
                        Qty: {c.totalQuantity}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-stone-500 dark:text-zinc-400 line-clamp-2">
                    {c.partyAddress}
                  </p>

                  <div className="grid grid-cols-2 gap-2 rounded-lg bg-stone-50 dark:bg-zinc-950/60 p-2.5 text-xs">
                    <div className="min-w-0 break-words">
                      <span className="text-stone-400">Party Challan:</span>{" "}
                      <span className="font-semibold text-stone-800 dark:text-zinc-200">
                        {c.partyChallanNo}
                      </span>
                    </div>
                    <div className="min-w-0 break-words">
                      <span className="text-stone-400">Vehicle:</span>{" "}
                      <span className="font-semibold text-stone-800 dark:text-zinc-200">
                        {c.vehicleNumber}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setPreviewChallan(c)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 py-2.5 sm:py-2 text-xs font-medium text-stone-700 dark:text-zinc-200 cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFormState({ open: true, mode: "edit", challan: c })
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 py-2.5 sm:py-2 text-xs font-medium text-stone-700 dark:text-zinc-200 cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => handleShare(c)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 py-2.5 sm:py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Share
                    </button>
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => handleDownload(c)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#4C1E0D] hover:bg-[#642812] py-2.5 sm:py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      PDF
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </main>

      {/* Modals */}
      {formState.open && (
        <ChallanFormModal
          mode={formState.mode}
          initialChallan={formState.challan}
          nextChallanNoPreview={nextChallanNoPreview}
          suggestions={suggestions}
          onClose={() =>
            setFormState({ open: false, mode: "create", challan: null })
          }
          onSaved={handleSaved}
          onDeleted={handleDeleted}
        />
      )}

      {previewChallan && (
        <ChallanPreviewModal
          challan={previewChallan}
          onClose={() => setPreviewChallan(null)}
          onEdit={(c) => {
            setPreviewChallan(null);
            setFormState({ open: true, mode: "edit", challan: c });
          }}
          onNotify={showToast}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:right-4 z-50 sm:max-w-sm rounded-xl bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 px-4 py-3 text-sm font-medium shadow-xl text-center sm:text-left">
          {toast}
        </div>
      )}
    </div>
  );
}
