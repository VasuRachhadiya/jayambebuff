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
  pcPrefix: string;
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

function ddmmyyyyToIso(val: string): string {
  if (!/^\d{2}-\d{2}-\d{4}$/.test(val.trim())) return "";
  const [dd, mm, yyyy] = val.trim().split("-");
  return `${yyyy}-${mm}-${dd}`;
}

function isoToDDMMYYYY(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) return "";
  const [yyyy, mm, dd] = iso.trim().split("-");
  return `${dd}-${mm}-${yyyy}`;
}

function filterStringSuggestions(
  items: string[],
  query: string,
  showAll: boolean,
  limit = 10
): string[] {
  if (showAll) return items.slice(0, limit);
  const q = query.trim().toLowerCase();
  if (!q) return items.slice(0, limit);
  return items.filter((v) => v.toLowerCase().includes(q)).slice(0, limit);
}

interface SuggestionDropdownProps<T> {
  isOpen: boolean;
  items: T[];
  getKey: (item: T) => string;
  onSelect: (item: T) => void;
  renderItem: (item: T) => React.ReactNode;
}

function SuggestionDropdown<T>({
  isOpen,
  items,
  getKey,
  onSelect,
  renderItem,
}: SuggestionDropdownProps<T>) {
  if (!isOpen || items.length === 0) return null;
  return (
    <div className="absolute left-0 right-0 z-30 mt-1 w-full rounded-xl border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg max-h-48 overflow-y-auto">
      {items.map((item) => (
        <button
          key={getKey(item)}
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onSelect(item);
          }}
          className="w-full text-left px-3.5 py-2 text-sm text-stone-900 dark:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-800 border-b last:border-b-0 border-stone-100 dark:border-zinc-800 cursor-pointer"
        >
          {renderItem(item)}
        </button>
      ))}
    </div>
  );
}

function splitPcNo(pcNo: string): { pcPrefix: string; pcDigits: string } {
  const trimmed = pcNo.trim().toUpperCase();
  const match = trimmed.match(/^([A-Z0-9]+)-(\d+)$/);
  if (match) {
    return { pcPrefix: match[1], pcDigits: match[2] };
  }
  const digitsOnly = trimmed.match(/^(\d+)$/);
  if (digitsOnly) {
    return { pcPrefix: "", pcDigits: digitsOnly[1] };
  }
  return {
    pcPrefix: trimmed.replace(/[^A-Z]/g, "") || "R",
    pcDigits: trimmed.replace(/\D/g, ""),
  };
}

function formatPcNo(prefix: string, digits: string): string {
  const cleanPrefix = prefix.trim().toUpperCase();
  return cleanPrefix ? `${cleanPrefix}-${digits}` : digits;
}

function makeEmptyItem(): ItemDraft {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    itemName: "",
    itemDescription: "",
    pcPrefix: "R",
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
        .map((item) => {
          const parsedPc = splitPcNo(item.pcNo);
          return {
            key: item.id,
            itemName: item.itemName,
            itemDescription: stripOuterParens(item.itemDescription),
            pcPrefix: parsedPc.pcPrefix,
            pcDigits: parsedPc.pcDigits,
            quantity: String(item.quantity),
          };
        });
    }
    return [makeEmptyItem()];
  });

  const [openMenu, setOpenMenu] = useState<{
    id: string;
    showAll: boolean;
  } | null>(null);
  const [showLivePreview, setShowLivePreview] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const openMenuFor = (id: string, showAll = false) => {
    setOpenMenu({ id, showAll });
  };

  const toggleMenuFor = (id: string) => {
    setOpenMenu((curr) =>
      curr?.id === id ? null : { id, showAll: true }
    );
  };

  const handleFieldBlur = (id: string) => {
    window.setTimeout(() => {
      setOpenMenu((curr) => (curr?.id === id ? null : curr));
    }, 180);
  };

  const handleEscapeKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setOpenMenu(null);
    }
  };

  const filteredParties = useMemo(() => {
    if (openMenu?.id === "partyName" && openMenu.showAll) {
      return suggestions.parties.slice(0, 10);
    }
    const q = partyName.trim().toLowerCase();
    if (!q) return suggestions.parties.slice(0, 10);
    return suggestions.parties
      .filter((p) => p.partyName.toLowerCase().includes(q))
      .slice(0, 10);
  }, [partyName, suggestions.parties, openMenu]);

  const orderedAddresses = useMemo(() => {
    const matchedParty = suggestions.parties.find(
      (p) => p.partyName.trim().toLowerCase() === partyName.trim().toLowerCase()
    );
    if (!matchedParty?.partyAddress) return suggestions.partyAddresses;
    const rest = suggestions.partyAddresses.filter(
      (addr) =>
        addr.trim().toLowerCase() !==
        matchedParty.partyAddress.trim().toLowerCase()
    );
    return [matchedParty.partyAddress, ...rest];
  }, [partyName, suggestions.parties, suggestions.partyAddresses]);

  const filteredAddresses = useMemo(
    () =>
      filterStringSuggestions(
        orderedAddresses,
        partyAddress,
        openMenu?.id === "partyAddress" && openMenu.showAll
      ),
    [orderedAddresses, partyAddress, openMenu]
  );

  const filteredVehicles = useMemo(
    () =>
      filterStringSuggestions(
        suggestions.vehicles,
        vehicleNumber,
        openMenu?.id === "vehicleNumber" && openMenu.showAll
      ),
    [suggestions.vehicles, vehicleNumber, openMenu]
  );

  const filteredPartyChallanNos = useMemo(
    () =>
      filterStringSuggestions(
        suggestions.partyChallanNos,
        partyChallanNo,
        openMenu?.id === "partyChallanNo" && openMenu.showAll
      ),
    [suggestions.partyChallanNos, partyChallanNo, openMenu]
  );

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
      challanDate: challanDate || getTodayISTFormatted(),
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
        pcNo: formatPcNo(item.pcPrefix, item.pcDigits || "0000"),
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
    setOpenMenu(null);
  };

  const updateItem = (
    key: string,
    field: keyof Omit<ItemDraft, "key">,
    value: string
  ) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        if (field === "pcPrefix") {
          return {
            ...row,
            pcPrefix: value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
          };
        }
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
        setError(`Row #${i + 1}: PC NO. must contain numbers.`);
        return;
      }
      const qty = Number.parseInt(row.quantity, 10);
      if (!Number.isFinite(qty) || qty < 1) {
        setError(`Row #${i + 1}: Quantity must be a whole number >= 1.`);
        return;
      }
    }

    if (!/^\d{2}-\d{2}-\d{4}$/.test(challanDate.trim())) {
      setError("Please select a valid Date (DD-MM-YYYY).");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        challanDate: challanDate.trim(),
        partyName: partyName.trim().toUpperCase(),
        partyAddress: partyAddress.trim(),
        vehicleNumber: vehicleNumber.trim().toUpperCase(),
        partyChallanNo: partyChallanNo.trim().toUpperCase(),
        items: items.map((row) => ({
          itemName: row.itemName.trim(),
          itemDescription: formatWithParens(row.itemDescription),
          pcNo: formatPcNo(row.pcPrefix, row.pcDigits),
          quantity: Number.parseInt(row.quantity, 10),
        })),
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
                  Date *
                </label>
                <input
                  id="challan-date"
                  type="date"
                  value={ddmmyyyyToIso(challanDate)}
                  onChange={(e) => {
                    const iso = e.target.value;
                    setChallanDate(iso ? isoToDDMMYYYY(iso) : "");
                  }}
                  required
                  className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] dark:focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-[#4C1E0D]/20"
                />
              </div>

              <div className="relative">
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="party-challan-no"
                    className="block text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-zinc-400"
                  >
                    Party Challan no. *
                  </label>
                  {suggestions.partyChallanNos.length > 0 && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => toggleMenuFor("partyChallanNo")}
                      className="text-xs font-medium text-[#4C1E0D] dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      {openMenu?.id === "partyChallanNo" ? "Hide" : "Recent"}
                    </button>
                  )}
                </div>
                <input
                  id="party-challan-no"
                  type="text"
                  autoComplete="off"
                  value={partyChallanNo}
                  onFocus={() => {
                    if (suggestions.partyChallanNos.length > 0) {
                      openMenuFor("partyChallanNo");
                    }
                  }}
                  onBlur={() => handleFieldBlur("partyChallanNo")}
                  onKeyDown={handleEscapeKey}
                  onChange={(e) => {
                    setUppercaseInput(e, setPartyChallanNo);
                    if (suggestions.partyChallanNos.length > 0) {
                      openMenuFor("partyChallanNo");
                    }
                  }}
                  placeholder="Party Challan no."
                  required
                  className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm uppercase text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] dark:focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-[#4C1E0D]/20"
                />
                <SuggestionDropdown
                  isOpen={openMenu?.id === "partyChallanNo"}
                  items={filteredPartyChallanNos}
                  getKey={(val) => val}
                  onSelect={(val) => {
                    setPartyChallanNo(val.toUpperCase());
                    setOpenMenu(null);
                  }}
                  renderItem={(val) => val}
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
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => toggleMenuFor("partyName")}
                        className="text-xs font-medium text-[#4C1E0D] dark:text-amber-400 hover:underline cursor-pointer"
                      >
                        {openMenu?.id === "partyName"
                          ? "Hide saved parties"
                          : "Saved parties"}
                      </button>
                    )}
                  </div>
                  <input
                    id="party-name"
                    type="text"
                    autoComplete="off"
                    value={partyName}
                    onFocus={() => {
                      if (suggestions.parties.length > 0) {
                        openMenuFor("partyName");
                      }
                    }}
                    onBlur={() => handleFieldBlur("partyName")}
                    onKeyDown={handleEscapeKey}
                    onChange={(e) => {
                      setUppercaseInput(e, setPartyName);
                      if (suggestions.parties.length > 0) {
                        openMenuFor("partyName");
                      }
                    }}
                    placeholder="Party Name"
                    required
                    className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2.5 text-sm font-semibold uppercase text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] dark:focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-[#4C1E0D]/20"
                  />

                  <SuggestionDropdown
                    isOpen={openMenu?.id === "partyName"}
                    items={filteredParties}
                    getKey={(p) => p.partyName}
                    onSelect={handleSelectParty}
                    renderItem={(p) => (
                      <>
                        <div className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                          {p.partyName}
                        </div>
                        <div className="text-xs text-stone-500 dark:text-zinc-400 line-clamp-1">
                          {p.partyAddress}
                        </div>
                      </>
                    )}
                  />
                </div>

                <div className="relative">
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="party-address"
                      className="block text-sm font-medium text-stone-700 dark:text-zinc-300"
                    >
                      Party Address *
                    </label>
                    {suggestions.partyAddresses.length > 0 && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => toggleMenuFor("partyAddress")}
                        className="text-xs font-medium text-[#4C1E0D] dark:text-amber-400 hover:underline cursor-pointer"
                      >
                        {openMenu?.id === "partyAddress"
                          ? "Hide saved addresses"
                          : "Saved addresses"}
                      </button>
                    )}
                  </div>
                  <textarea
                    id="party-address"
                    rows={3}
                    value={partyAddress}
                    onFocus={() => {
                      if (suggestions.partyAddresses.length > 0) {
                        openMenuFor("partyAddress");
                      }
                    }}
                    onBlur={() => handleFieldBlur("partyAddress")}
                    onKeyDown={handleEscapeKey}
                    onChange={(e) => {
                      setPartyAddress(e.target.value);
                      if (suggestions.partyAddresses.length > 0) {
                        openMenuFor("partyAddress");
                      }
                    }}
                    placeholder="Party Address"
                    required
                    className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2 text-sm text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] dark:focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-[#4C1E0D]/20"
                  />
                  <SuggestionDropdown
                    isOpen={openMenu?.id === "partyAddress"}
                    items={filteredAddresses}
                    getKey={(addr) => addr}
                    onSelect={(addr) => {
                      setPartyAddress(addr);
                      setOpenMenu(null);
                    }}
                    renderItem={(addr) => (
                      <span className="whitespace-pre-line line-clamp-2">
                        {addr}
                      </span>
                    )}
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
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => toggleMenuFor("vehicleNumber")}
                      className="text-xs font-medium text-[#4C1E0D] dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      {openMenu?.id === "vehicleNumber" ? "Hide" : "Recent"}
                    </button>
                  )}
                </div>
                <input
                  id="vehicle-number"
                  type="text"
                  autoComplete="off"
                  value={vehicleNumber}
                  onFocus={() => {
                    if (suggestions.vehicles.length > 0) {
                      openMenuFor("vehicleNumber");
                    }
                  }}
                  onBlur={() => handleFieldBlur("vehicleNumber")}
                  onKeyDown={handleEscapeKey}
                  onChange={(e) => {
                    setUppercaseInput(e, setVehicleNumber);
                    if (suggestions.vehicles.length > 0) {
                      openMenuFor("vehicleNumber");
                    }
                  }}
                  placeholder="Vehicle Number"
                  required
                  className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2.5 text-sm uppercase text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] dark:focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-[#4C1E0D]/20"
                />

                <SuggestionDropdown
                  isOpen={openMenu?.id === "vehicleNumber"}
                  items={filteredVehicles}
                  getKey={(v) => v}
                  onSelect={(v) => {
                    setVehicleNumber(v.toUpperCase());
                    setOpenMenu(null);
                  }}
                  renderItem={(v) => v}
                />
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
                        <div className="relative">
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-xs font-medium text-stone-600 dark:text-zinc-400">
                              Item Name *
                            </label>
                            {suggestions.itemNames.length > 0 && (
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() =>
                                  toggleMenuFor(`itemName-${row.key}`)
                                }
                                className="text-[11px] font-medium text-[#4C1E0D] dark:text-amber-400 hover:underline cursor-pointer"
                              >
                                {openMenu?.id === `itemName-${row.key}`
                                  ? "Hide"
                                  : "Recent"}
                              </button>
                            )}
                          </div>
                          <input
                            type="text"
                            autoComplete="off"
                            value={row.itemName}
                            onFocus={() => {
                              if (suggestions.itemNames.length > 0) {
                                openMenuFor(`itemName-${row.key}`);
                              }
                            }}
                            onBlur={() =>
                              handleFieldBlur(`itemName-${row.key}`)
                            }
                            onKeyDown={handleEscapeKey}
                            onChange={(e) => {
                              updateItem(row.key, "itemName", e.target.value);
                              if (suggestions.itemNames.length > 0) {
                                openMenuFor(`itemName-${row.key}`);
                              }
                            }}
                            placeholder="Item Name"
                            required
                            className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm font-semibold text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] focus:outline-none"
                          />
                          <SuggestionDropdown
                            isOpen={openMenu?.id === `itemName-${row.key}`}
                            items={filterStringSuggestions(
                              suggestions.itemNames,
                              row.itemName,
                              openMenu?.id === `itemName-${row.key}` &&
                                openMenu.showAll
                            )}
                            getKey={(val) => val}
                            onSelect={(val) => {
                              updateItem(row.key, "itemName", val);
                              setOpenMenu(null);
                            }}
                            renderItem={(val) => val}
                          />
                        </div>
                        <div className="relative">
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-xs font-medium text-stone-500 dark:text-zinc-400">
                              Sub-description
                            </label>
                            {suggestions.itemDescriptions.length > 0 && (
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() =>
                                  toggleMenuFor(`itemDesc-${row.key}`)
                                }
                                className="text-[11px] font-medium text-[#4C1E0D] dark:text-amber-400 hover:underline cursor-pointer"
                              >
                                {openMenu?.id === `itemDesc-${row.key}`
                                  ? "Hide"
                                  : "Recent"}
                              </button>
                            )}
                          </div>
                          <div className="flex items-stretch rounded-lg border border-stone-200 dark:border-zinc-700 overflow-hidden bg-white dark:bg-zinc-900 focus-within:border-[#4C1E0D]">
                            <span className="inline-flex items-center px-2.5 bg-stone-100 dark:bg-zinc-800 border-r border-stone-200 dark:border-zinc-700 text-sm font-bold text-stone-600 dark:text-zinc-300 select-none">
                              (
                            </span>
                            <input
                              type="text"
                              autoComplete="off"
                              value={row.itemDescription}
                              onFocus={() => {
                                if (suggestions.itemDescriptions.length > 0) {
                                  openMenuFor(`itemDesc-${row.key}`);
                                }
                              }}
                              onBlur={() =>
                                handleFieldBlur(`itemDesc-${row.key}`)
                              }
                              onKeyDown={handleEscapeKey}
                              onChange={(e) => {
                                updateItem(
                                  row.key,
                                  "itemDescription",
                                  e.target.value
                                );
                                if (suggestions.itemDescriptions.length > 0) {
                                  openMenuFor(`itemDesc-${row.key}`);
                                }
                              }}
                              placeholder="Sub-description"
                              className="w-full px-2.5 py-1.5 text-sm text-stone-800 dark:text-zinc-200 bg-transparent focus:outline-none"
                            />
                            <span className="inline-flex items-center px-2.5 bg-stone-100 dark:bg-zinc-800 border-l border-stone-200 dark:border-zinc-700 text-sm font-bold text-stone-600 dark:text-zinc-300 select-none">
                              )
                            </span>
                          </div>
                          <SuggestionDropdown
                            isOpen={openMenu?.id === `itemDesc-${row.key}`}
                            items={filterStringSuggestions(
                              suggestions.itemDescriptions,
                              row.itemDescription,
                              openMenu?.id === `itemDesc-${row.key}` &&
                                openMenu.showAll
                            )}
                            getKey={(val) => val}
                            onSelect={(val) => {
                              updateItem(row.key, "itemDescription", val);
                              setOpenMenu(null);
                            }}
                            renderItem={(val) => `(${val})`}
                          />
                        </div>
                      </div>

                      {/* PC NO. with editable prefix and numeric value */}
                      <div className="col-span-1 sm:col-span-3 relative">
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-medium text-stone-600 dark:text-zinc-400">
                            PC NO. *
                          </label>
                          {suggestions.pcNos.length > 0 && (
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() =>
                                toggleMenuFor(`pcNo-${row.key}`)
                              }
                              className="text-[11px] font-medium text-[#4C1E0D] dark:text-amber-400 hover:underline cursor-pointer"
                            >
                              {openMenu?.id === `pcNo-${row.key}`
                                ? "Hide"
                                : "Recent"}
                            </button>
                          )}
                        </div>
                        <div className="flex items-stretch rounded-lg border border-stone-300 dark:border-zinc-700 overflow-hidden bg-white dark:bg-zinc-900 focus-within:border-[#4C1E0D]">
                          <input
                            type="text"
                            autoComplete="off"
                            aria-label="PC NO. prefix"
                            maxLength={10}
                            value={row.pcPrefix}
                            onFocus={() => {
                              if (suggestions.pcNos.length > 0) {
                                openMenuFor(`pcNo-${row.key}`);
                              }
                            }}
                            onBlur={() => handleFieldBlur(`pcNo-${row.key}`)}
                            onKeyDown={handleEscapeKey}
                            onChange={(e) => {
                              updateItem(row.key, "pcPrefix", e.target.value);
                              if (suggestions.pcNos.length > 0) {
                                openMenuFor(`pcNo-${row.key}`);
                              }
                            }}
                            placeholder="R"
                            className="w-11 sm:w-12 shrink-0 px-1.5 py-2 text-center bg-stone-100 dark:bg-zinc-800 border-r border-stone-300 dark:border-zinc-700 text-sm font-bold uppercase text-stone-800 dark:text-zinc-100 focus:bg-white dark:focus:bg-zinc-900 focus:outline-none"
                          />
                          {row.pcPrefix && (
                            <span className="inline-flex items-center px-1 bg-stone-50 dark:bg-zinc-800/60 border-r border-stone-200 dark:border-zinc-700 text-sm font-bold text-stone-500 dark:text-zinc-400 select-none">
                              -
                            </span>
                          )}
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            onKeyDown={(e) => {
                              blockNonDigitKeys(e);
                              handleEscapeKey(e);
                            }}
                            value={row.pcDigits}
                            onFocus={() => {
                              if (suggestions.pcNos.length > 0) {
                                openMenuFor(`pcNo-${row.key}`);
                              }
                            }}
                            onBlur={() => handleFieldBlur(`pcNo-${row.key}`)}
                            onChange={(e) => {
                              updateItem(row.key, "pcDigits", e.target.value);
                              if (suggestions.pcNos.length > 0) {
                                openMenuFor(`pcNo-${row.key}`);
                              }
                            }}
                            placeholder="PC NO."
                            required
                            className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 bg-transparent focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </div>
                        <SuggestionDropdown
                          isOpen={openMenu?.id === `pcNo-${row.key}`}
                          items={filterStringSuggestions(
                            suggestions.pcNos,
                            row.pcDigits
                              ? formatPcNo(row.pcPrefix, row.pcDigits)
                              : row.pcPrefix !== "R"
                                ? row.pcPrefix
                                : "",
                            openMenu?.id === `pcNo-${row.key}` &&
                              openMenu.showAll
                          )}
                          getKey={(val) => val}
                          onSelect={(val) => {
                            const parsedPc = splitPcNo(val);
                            setItems((prev) =>
                              prev.map((r) =>
                                r.key === row.key
                                  ? {
                                      ...r,
                                      pcPrefix: parsedPc.pcPrefix,
                                      pcDigits: parsedPc.pcDigits,
                                    }
                                  : r
                              )
                            );
                            setOpenMenu(null);
                          }}
                          renderItem={(val) => val}
                        />
                      </div>

                      {/* Quantity */}
                      <div className="col-span-1 sm:col-span-2 relative">
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-medium text-stone-600 dark:text-zinc-400">
                            Quantity *
                          </label>
                          {suggestions.quantities.length > 0 && (
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() =>
                                toggleMenuFor(`quantity-${row.key}`)
                              }
                              className="text-[11px] font-medium text-[#4C1E0D] dark:text-amber-400 hover:underline cursor-pointer"
                            >
                              {openMenu?.id === `quantity-${row.key}`
                                ? "Hide"
                                : "Recent"}
                            </button>
                          )}
                        </div>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          step={1}
                          onKeyDown={(e) => {
                            blockNonDigitKeys(e);
                            handleEscapeKey(e);
                          }}
                          value={row.quantity}
                          onFocus={() => {
                            if (suggestions.quantities.length > 0) {
                              openMenuFor(`quantity-${row.key}`);
                            }
                          }}
                          onBlur={() =>
                            handleFieldBlur(`quantity-${row.key}`)
                          }
                          onChange={(e) => {
                            updateItem(row.key, "quantity", e.target.value);
                            if (suggestions.quantities.length > 0) {
                              openMenuFor(`quantity-${row.key}`);
                            }
                          }}
                          placeholder="Quantity"
                          required
                          className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-right font-semibold text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <SuggestionDropdown
                          isOpen={openMenu?.id === `quantity-${row.key}`}
                          items={filterStringSuggestions(
                            suggestions.quantities,
                            row.quantity,
                            openMenu?.id === `quantity-${row.key}` &&
                              openMenu.showAll
                          )}
                          getKey={(val) => val}
                          onSelect={(val) => {
                            updateItem(row.key, "quantity", val);
                            setOpenMenu(null);
                          }}
                          renderItem={(val) => val}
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
