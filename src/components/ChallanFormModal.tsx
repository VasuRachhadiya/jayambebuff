"use client";

import React, { useMemo, useState } from "react";
import {
  Eye,
  Lock,
  Plus,
  Save,
  Trash2,
  X,
  Building2,
  Truck,
} from "lucide-react";
import type {
  ChallanDTO,
  ChallanSuggestions,
  PartySuggestion,
} from "@/lib/types";
import { apiFetch } from "@/lib/client-api";
import { ChallanPaperPreview } from "./ChallanPaperPreview";

interface ItemDraft {
  key: string;
  itemName: string;
  itemDescription: string;
  pcDigits: string;
  quantity: string;
}

interface ChallanFormModalProps {
  mode: "create" | "edit";
  initialChallan?: ChallanDTO | null;
  nextChallanNoPreview: number;
  suggestions: ChallanSuggestions;
  onClose: () => void;
  onSaved: (challan: ChallanDTO, action: "created" | "updated") => void;
  onDeleted?: (challanId: string) => void;
}

function getTodayISTFormatted(): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(new Date());
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  return `${d}-${m}-${y}`;
}

function makeEmptyItem(): ItemDraft {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    itemName: "",
    itemDescription: "",
    pcDigits: "",
    quantity: "",
  };
}

function stripOuterParens(val: string): string {
  return val.trim().replace(/^\(+|\)+$/g, "").trim();
}

function formatWithParens(val: string): string {
  const inner = stripOuterParens(val);
  return inner.length > 0 ? `(${inner})` : "";
}

function setUppercaseInput(
  e: React.ChangeEvent<HTMLInputElement>,
  setter: (val: string) => void
) {
  const input = e.currentTarget;
  const start = input.selectionStart;
  const end = input.selectionEnd;
  const upper = input.value.toUpperCase();
  setter(upper);
  if (start !== null && end !== null) {
    requestAnimationFrame(() => {
      try {
        input.setSelectionRange(start, end);
      } catch {
        // ignore selection errors
      }
    });
  }
}

export function ChallanFormModal({
  mode,
  initialChallan,
  nextChallanNoPreview,
  suggestions,
  onClose,
  onSaved,
  onDeleted,
}: ChallanFormModalProps) {
  const isEdit = mode === "edit" && Boolean(initialChallan);

  const [partyName, setPartyName] = useState(
    (initialChallan?.partyName ?? "").toUpperCase()
  );
  const [partyAddress, setPartyAddress] = useState(
    initialChallan?.partyAddress ?? ""
  );
  const [vehicleNumber, setVehicleNumber] = useState(
    (initialChallan?.vehicleNumber ?? "").toUpperCase()
  );
  const [partyChallanNo, setPartyChallanNo] = useState(
    (initialChallan?.partyChallanNo ?? "").toUpperCase()
  );
  const [challanDate, setChallanDate] = useState(
    initialChallan?.challanDate ?? getTodayISTFormatted()
  );

  const [items, setItems] = useState<ItemDraft[]>(() => {
    if (initialChallan && initialChallan.items.length > 0) {
      return [...initialChallan.items]
        .sort((a, b) => a.rowIndex - b.rowIndex)
        .map((item) => ({
          key: item.id,
          itemName: item.itemName,
          itemDescription: stripOuterParens(item.itemDescription),
          pcDigits: item.pcNo.replace(/^R-/i, ""),
          quantity: String(item.quantity),
        }));
    }
    return [makeEmptyItem()];
  });

  const [showPartyMenu, setShowPartyMenu] = useState(false);
  const [showVehicleMenu, setShowVehicleMenu] = useState(false);
  const [showLivePreview, setShowLivePreview] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const filteredParties = useMemo(() => {
    const q = partyName.trim().toLowerCase();
    if (!q) return suggestions.parties.slice(0, 8);
    return suggestions.parties
      .filter((p) => p.partyName.toLowerCase().includes(q))
      .slice(0, 8);
  }, [partyName, suggestions.parties]);

  const filteredVehicles = useMemo(() => {
    const q = vehicleNumber.trim().toLowerCase();
    if (!q) return suggestions.vehicles.slice(0, 8);
    return suggestions.vehicles
      .filter((v) => v.toLowerCase().includes(q))
      .slice(0, 8);
  }, [vehicleNumber, suggestions.vehicles]);

  const totalQuantity = useMemo(
    () =>
      items.reduce((sum, item) => {
        const n = Number.parseInt(item.quantity, 10);
        return sum + (Number.isFinite(n) && n > 0 ? n : 0);
      }, 0),
    [items]
  );

  const previewChallan: ChallanDTO = useMemo(
    () => ({
      id: initialChallan?.id ?? "preview",
      challanNo: initialChallan?.challanNo ?? nextChallanNoPreview,
      challanDate,
      partyName: partyName || "PARTY NAME",
      partyAddress: partyAddress || "Party Address",
      vehicleNumber: vehicleNumber || "-",
      partyChallanNo: partyChallanNo || "-",
      totalQuantity,
      driveFileId: null,
      driveSyncedAt: null,
      createdAt: initialChallan?.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items: items.map((item, idx) => ({
        id: item.key,
        rowIndex: idx + 1,
        itemName: item.itemName || "Item Name",
        itemDescription: formatWithParens(item.itemDescription),
        pcNo: `R-${item.pcDigits || "0000"}`,
        quantity: Number.parseInt(item.quantity, 10) || 0,
      })),
    }),
    [
      initialChallan,
      nextChallanNoPreview,
      challanDate,
      partyName,
      partyAddress,
      vehicleNumber,
      partyChallanNo,
      totalQuantity,
      items,
    ]
  );

  const handleSelectParty = (party: PartySuggestion) => {
    setPartyName(party.partyName.toUpperCase());
    setPartyAddress(party.partyAddress);
    setShowPartyMenu(false);
  };

  const updateItem = (
    key: string,
    field: keyof Omit<ItemDraft, "key">,
    value: string
  ) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        if (field === "pcDigits" || field === "quantity") {
          return { ...row, [field]: value.replace(/\D/g, "") };
        }
        if (field === "itemDescription") {
          return { ...row, itemDescription: value.replace(/^\(+|\)+$/g, "") };
        }
        return { ...row, [field]: value };
      })
    );
  };

  const addItemRow = () => {
    setItems((prev) => [...prev, makeEmptyItem()]);
  };

  const removeItemRow = (key: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((row) => row.key !== key));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!partyName.trim()) {
      setError("Party name is required.");
      return;
    }
    if (!partyAddress.trim()) {
      setError("Party address is required.");
      return;
    }
    if (!vehicleNumber.trim()) {
      setError("Vehicle number / transportation detail is required.");
      return;
    }
    if (!partyChallanNo.trim()) {
      setError("Party Challan no. is required.");
      return;
    }

    for (let i = 0; i < items.length; i++) {
      const row = items[i];
      if (!row.itemName.trim()) {
        setError(`Row #${i + 1}: Item Name is required.`);
        return;
      }
      if (!/^\d+$/.test(row.pcDigits)) {
        setError(`Row #${i + 1}: PC NO. must contain numbers only after R-.`);
        return;
      }
      const qty = Number.parseInt(row.quantity, 10);
      if (!Number.isFinite(qty) || qty < 1) {
        setError(`Row #${i + 1}: Quantity must be a whole number >= 1.`);
        return;
      }
    }

    if (isEdit && !/^\d{2}-\d{2}-\d{4}$/.test(challanDate.trim())) {
      setError("Date must be in DD-MM-YYYY format.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        partyName: partyName.trim().toUpperCase(),
        partyAddress: partyAddress.trim(),
        vehicleNumber: vehicleNumber.trim().toUpperCase(),
        partyChallanNo: partyChallanNo.trim().toUpperCase(),
        items: items.map((row) => ({
          itemName: row.itemName.trim(),
          itemDescription: formatWithParens(row.itemDescription),
          pcDigits: row.pcDigits,
          quantity: Number.parseInt(row.quantity, 10),
        })),
        ...(isEdit ? { challanDate: challanDate.trim() } : {}),
      };

      if (isEdit && initialChallan) {
        const res = await apiFetch<{ challan: ChallanDTO }>(
          `/api/challans/${initialChallan.id}`,
          {
            method: "PATCH",
            body: JSON.stringify(payload),
          }
        );
        onSaved(res.challan, "updated");
      } else {
        const res = await apiFetch<{ challan: ChallanDTO }>("/api/challans", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        onSaved(res.challan, "created");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save challan.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!isEdit || !initialChallan || !onDeleted) return;
    setDeleting(true);
    setError(null);
    try {
      await apiFetch(`/api/challans/${initialChallan.id}`, {
        method: "DELETE",
      });
      onDeleted(initialChallan.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete challan."
      );
      setDeleting(false);
    }
  };

  const blockNonDigitKeys = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (["e", "E", "+", "-", "."].includes(e.key)) {
      e.preventDefault();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs sm:p-4 overflow-y-auto">
      <div className="relative w-full max-w-5xl rounded-none sm:rounded-2xl border-0 sm:border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl h-[100dvh] sm:h-auto sm:max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-stone-200 dark:border-zinc-800 bg-[#4C1E0D] px-4 sm:px-5 py-3.5 sm:py-4 text-white shrink-0">
          <div className="flex items-center gap-3 flex-wrap min-w-0">
            <h2 className="text-base sm:text-lg font-bold truncate">
              {isEdit
                ? `Edit Delivery Challan #${initialChallan?.challanNo}`
                : "Create Delivery Challan"}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowLivePreview((v) => !v)}
              className="hidden md:inline-flex items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
              {showLivePreview ? "Back to Form" : "Live Paper Preview"}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        {showLivePreview ? (
          <div className="hidden md:block flex-1 overflow-y-auto bg-stone-200 dark:bg-zinc-950 p-4 sm:p-6">
            <ChallanPaperPreview challan={previewChallan} />
          </div>
        ) : (
          <form
            id="challan-form"
            onSubmit={handleSubmit}
            className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6"
          >
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            {/* Challan Details & Transportation */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50/70 dark:bg-zinc-950/50 p-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-zinc-400 mb-1.5">
                  Challan No.
                </label>
                <div className="flex items-center gap-2 rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-100 dark:bg-zinc-900 px-3 py-2 text-sm font-semibold text-stone-600 dark:text-zinc-300">
                  <Lock className="h-3.5 w-3.5 text-stone-400" />
                  {isEdit
                    ? initialChallan?.challanNo
                    : nextChallanNoPreview}
                </div>
              </div>

              <div>
                <label
                  htmlFor="challan-date"
                  className="block text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-zinc-400 mb-1.5"
                >
                  Date
                </label>
                <input
                  id="challan-date"
                  type="text"
                  value={challanDate}
                  onChange={(e) => setChallanDate(e.target.value)}
                  readOnly={!isEdit}
                  placeholder="Date"
                  className={`w-full rounded-lg border px-3 py-2 text-sm ${
                    isEdit
                      ? "border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] focus:outline-none"
                      : "border-stone-200 dark:border-zinc-800 bg-stone-100 dark:bg-zinc-900 text-stone-600 dark:text-zinc-300 cursor-not-allowed"
                  }`}
                />
              </div>

              <div>
                <label
                  htmlFor="party-challan-no"
                  className="block text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-zinc-400 mb-1.5"
                >
                  Party Challan no. *
                </label>
                <input
                  id="party-challan-no"
                  type="text"
                  value={partyChallanNo}
                  onChange={(e) => setUppercaseInput(e, setPartyChallanNo)}
                  placeholder="Party Challan no."
                  required
                  className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm uppercase text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] dark:focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-[#4C1E0D]/20"
                />
              </div>
            </div>

            {/* Party & Vehicle Section */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Party Details */}
              <div className="lg:col-span-7 space-y-3">
                <div className="relative">
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="party-name"
                      className="text-sm font-semibold text-stone-800 dark:text-zinc-200 flex items-center gap-1.5"
                    >
                      <Building2 className="h-4 w-4 text-[#4C1E0D] dark:text-amber-400" />
                      Party Name *
                    </label>
                    {suggestions.parties.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowPartyMenu((v) => !v)}
                        className="text-xs font-medium text-[#4C1E0D] dark:text-amber-400 hover:underline cursor-pointer"
                      >
                        {showPartyMenu ? "Hide saved parties" : "Saved parties"}
                      </button>
                    )}
                  </div>
                  <input
                    id="party-name"
                    type="text"
                    value={partyName}
                    onFocus={() => {
                      if (suggestions.parties.length > 0) setShowPartyMenu(true);
                    }}
                    onBlur={() => setTimeout(() => setShowPartyMenu(false), 180)}
                    onChange={(e) => setUppercaseInput(e, setPartyName)}
                    placeholder="Party Name"
                    required
                    className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2.5 text-sm font-semibold uppercase text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] dark:focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-[#4C1E0D]/20"
                  />

                  {showPartyMenu && filteredParties.length > 0 && (
                    <div className="absolute z-20 mt-1 w-full rounded-xl border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg max-h-56 overflow-y-auto">
                      {filteredParties.map((p) => (
                        <button
                          key={p.partyName}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectParty(p);
                          }}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-stone-100 dark:hover:bg-zinc-800 border-b last:border-b-0 border-stone-100 dark:border-zinc-800 cursor-pointer"
                        >
                          <div className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                            {p.partyName}
                          </div>
                          <div className="text-xs text-stone-500 dark:text-zinc-400 line-clamp-1">
                            {p.partyAddress}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="party-address"
                    className="block text-sm font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                  >
                    Party Address *
                  </label>
                  <textarea
                    id="party-address"
                    rows={3}
                    value={partyAddress}
                    onChange={(e) => setPartyAddress(e.target.value)}
                    placeholder="Party Address"
                    required
                    className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2 text-sm text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] dark:focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-[#4C1E0D]/20"
                  />
                </div>
              </div>

              {/* Transportation Details */}
              <div className="lg:col-span-5 relative">
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="vehicle-number"
                    className="text-sm font-semibold text-stone-800 dark:text-zinc-200 flex items-center gap-1.5"
                  >
                    <Truck className="h-4 w-4 text-[#4C1E0D] dark:text-amber-400" />
                    Vehicle Number *
                  </label>
                  {suggestions.vehicles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowVehicleMenu((v) => !v)}
                      className="text-xs font-medium text-[#4C1E0D] dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      {showVehicleMenu ? "Hide" : "Recent"}
                    </button>
                  )}
                </div>
                <input
                  id="vehicle-number"
                  type="text"
                  value={vehicleNumber}
                  onFocus={() => {
                    if (suggestions.vehicles.length > 0)
                      setShowVehicleMenu(true);
                  }}
                  onBlur={() => setTimeout(() => setShowVehicleMenu(false), 180)}
                  onChange={(e) => setUppercaseInput(e, setVehicleNumber)}
                  placeholder="Vehicle Number"
                  required
                  className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2.5 text-sm uppercase text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] dark:focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-[#4C1E0D]/20"
                />

                {showVehicleMenu && filteredVehicles.length > 0 && (
                  <div className="absolute z-20 mt-1 w-full rounded-xl border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg max-h-48 overflow-y-auto">
                    {filteredVehicles.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setVehicleNumber(v.toUpperCase());
                          setShowVehicleMenu(false);
                        }}
                        className="w-full text-left px-3.5 py-2 text-sm text-stone-900 dark:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-800 border-b last:border-b-0 border-stone-100 dark:border-zinc-800 cursor-pointer"
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Dynamic Items Table */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-stone-800 dark:text-zinc-100">
                  Items ({items.length})
                </h3>
                <button
                  type="button"
                  onClick={addItemRow}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 dark:bg-zinc-800 hover:bg-stone-800 dark:hover:bg-zinc-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Item
                </button>
              </div>

              <div className="space-y-3">
                {items.map((row, idx) => (
                  <div
                    key={row.key}
                    className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50/50 dark:bg-zinc-950/60 p-3 sm:p-3.5"
                  >
                    <div className="flex sm:hidden items-center justify-between mb-2.5 pb-2 border-b border-stone-200/80 dark:border-zinc-800">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#4C1E0D] text-xs font-bold text-white">
                        #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeItemRow(row.key)}
                        disabled={items.length <= 1}
                        title="Remove item"
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-200 dark:border-zinc-700 px-2.5 py-1 text-xs font-medium text-stone-500 hover:text-red-600 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-12 gap-3 items-start">
                      {/* # Index (desktop) */}
                      <div className="hidden sm:flex sm:col-span-1 flex-col items-start">
                        <span className="text-xs font-semibold uppercase text-stone-400">
                          #
                        </span>
                        <span className="mt-1 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#4C1E0D] text-xs font-bold text-white">
                          {idx + 1}
                        </span>
                      </div>

                      {/* Item Name (2 inputs) */}
                      <div className="col-span-2 sm:col-span-5 space-y-2">
                        <div>
                          <label className="block text-xs font-medium text-stone-600 dark:text-zinc-400 mb-1">
                            Item Name *
                          </label>
                          <input
                            type="text"
                            value={row.itemName}
                            onChange={(e) =>
                              updateItem(row.key, "itemName", e.target.value)
                            }
                            placeholder="Item Name"
                            required
                            className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm font-semibold text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-stone-500 dark:text-zinc-400 mb-1">
                            Sub-description
                          </label>
                          <div className="flex items-stretch rounded-lg border border-stone-200 dark:border-zinc-700 overflow-hidden bg-white dark:bg-zinc-900 focus-within:border-[#4C1E0D]">
                            <span className="inline-flex items-center px-2.5 bg-stone-100 dark:bg-zinc-800 border-r border-stone-200 dark:border-zinc-700 text-sm font-bold text-stone-600 dark:text-zinc-300 select-none">
                              (
                            </span>
                            <input
                              type="text"
                              value={row.itemDescription}
                              onChange={(e) =>
                                updateItem(
                                  row.key,
                                  "itemDescription",
                                  e.target.value
                                )
                              }
                              placeholder="Sub-description"
                              className="w-full px-2.5 py-1.5 text-sm text-stone-800 dark:text-zinc-200 bg-transparent focus:outline-none"
                            />
                            <span className="inline-flex items-center px-2.5 bg-stone-100 dark:bg-zinc-800 border-l border-stone-200 dark:border-zinc-700 text-sm font-bold text-stone-600 dark:text-zinc-300 select-none">
                              )
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* PC NO. with fixed non-editable R- prefix */}
                      <div className="col-span-1 sm:col-span-3">
                        <label className="block text-xs font-medium text-stone-600 dark:text-zinc-400 mb-1">
                          PC NO. *
                        </label>
                        <div className="flex items-stretch rounded-lg border border-stone-300 dark:border-zinc-700 overflow-hidden bg-white dark:bg-zinc-900 focus-within:border-[#4C1E0D]">
                          <span className="inline-flex items-center px-2.5 bg-stone-100 dark:bg-zinc-800 border-r border-stone-300 dark:border-zinc-700 text-sm font-bold text-stone-700 dark:text-zinc-200 select-none">
                            R-
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            onKeyDown={blockNonDigitKeys}
                            value={row.pcDigits}
                            onChange={(e) =>
                              updateItem(row.key, "pcDigits", e.target.value)
                            }
                            placeholder="PC NO."
                            required
                            className="w-full px-2.5 sm:px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 bg-transparent focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </div>
                      </div>

                      {/* Quantity */}
                      <div className="col-span-1 sm:col-span-2">
                        <label className="block text-xs font-medium text-stone-600 dark:text-zinc-400 mb-1">
                          Quantity *
                        </label>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          step={1}
                          onKeyDown={blockNonDigitKeys}
                          value={row.quantity}
                          onChange={(e) =>
                            updateItem(row.key, "quantity", e.target.value)
                          }
                          placeholder="Quantity"
                          required
                          className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-right font-semibold text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                      </div>

                      {/* Remove button (desktop) */}
                      <div className="hidden sm:flex sm:col-span-1 justify-end pt-6">
                        <button
                          type="button"
                          onClick={() => removeItemRow(row.key)}
                          disabled={items.length <= 1}
                          title="Remove item"
                          className="inline-flex items-center justify-center rounded-lg border border-stone-200 dark:border-zinc-700 p-2 text-stone-500 hover:text-red-600 hover:border-red-200 dark:hover:border-red-900 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Live Total Bar */}
              <div className="flex items-center justify-between rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-100 dark:bg-zinc-800/80 px-4 py-3">
                <span className="text-sm font-bold text-stone-700 dark:text-zinc-200">
                  Total Quantity
                </span>
                <span className="text-lg font-bold text-[#4C1E0D] dark:text-amber-400 tabular-nums">
                  {totalQuantity}
                </span>
              </div>
            </div>
          </form>
        )}

        {/* Modal Footer */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-t border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950 px-4 sm:px-5 py-3 shrink-0">
          <div>
            {isEdit && onDeleted && (
              <>
                {confirmDelete ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-red-600 dark:text-red-400 font-medium">
                      Delete Challan #{initialChallan?.challanNo}?
                    </span>
                    <button
                      type="button"
                      onClick={handleDelete}
                      disabled={deleting}
                      className="rounded-lg bg-red-600 hover:bg-red-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      {deleting ? "Deleting..." : "Confirm Delete"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-lg border border-stone-300 dark:border-zinc-700 px-2.5 py-1.5 text-xs text-stone-700 dark:text-zinc-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/60 px-3 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Challan
                  </button>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-2.5 sm:ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-4 py-2.5 sm:py-2 text-sm font-medium text-stone-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="challan-form"
              disabled={saving}
              onClick={showLivePreview ? () => setShowLivePreview(false) : undefined}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-lg bg-[#4C1E0D] hover:bg-[#642812] disabled:opacity-60 px-5 py-2.5 sm:py-2 text-sm font-semibold text-white shadow-sm transition-colors cursor-pointer"
            >
              <Save className="h-4 w-4" />
              {saving
                ? "Saving..."
                : isEdit
                  ? "Save Changes"
                  : "Save Challan"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
