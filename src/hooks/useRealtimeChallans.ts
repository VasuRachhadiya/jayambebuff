"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";

interface SyncSignature {
  count: number;
  latestUpdatedAt: string | null;
  maxChallanNo: number;
  mode?: "postgres" | "blob" | "memory";
}

export type SyncStatus = "realtime" | "live" | "syncing";

export function useRealtimeChallans(
  onRemoteChange: () => Promise<void> | void,
  initialSync: SyncSignature
) {
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("live");
  const lastSignatureRef = useRef<string>(
    `${initialSync.count}:${initialSync.latestUpdatedAt ?? ""}:${initialSync.maxChallanNo}`
  );
  const pollIntervalMs = initialSync.mode === "blob" ? 45_000 : 3_000;
  const callbackRef = useRef(onRemoteChange);
  useEffect(() => {
    callbackRef.current = onRemoteChange;
  }, [onRemoteChange]);

  const updateKnownSignature = useCallback((sig: SyncSignature) => {
    lastSignatureRef.current = `${sig.count}:${sig.latestUpdatedAt ?? ""}:${sig.maxChallanNo}`;
  }, []);

  const broadcastLocalChange = useCallback(() => {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel("jab-challans-sync");
      ch.postMessage({ type: "challan-mutated", at: Date.now() });
      ch.close();
    }
  }, []);

  useEffect(() => {
    let active = true;

    // 1. Same-browser instant tab-to-tab broadcast
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      bc = new BroadcastChannel("jab-challans-sync");
      bc.onmessage = () => {
        if (active) callbackRef.current();
      };
    }

    // 2. Supabase Realtime WebSocket subscription when public Supabase keys exist
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    let supabaseClient: ReturnType<typeof createClient> | null = null;
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null =
      null;

    if (supabaseUrl && supabaseAnonKey) {
      try {
        supabaseClient = createClient(supabaseUrl, supabaseAnonKey);
        channel = supabaseClient
          .channel("jab-challans-realtime")
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "challans" },
            () => {
              if (active) callbackRef.current();
            }
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "challan_items" },
            () => {
              if (active) callbackRef.current();
            }
          )
          .subscribe((status) => {
            if (!active) return;
            if (status === "SUBSCRIBED") {
              setSyncStatus("realtime");
            }
          });
      } catch {
        // Fall back to lightweight signature sync below
      }
    }

    // 3. Lightweight cross-device sync check
    const checkSync = async () => {
      if (!active || document.visibilityState === "hidden") return;
      try {
        const res = await fetch("/api/challans/sync", {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!res.ok) return;
        const data: SyncSignature = await res.json();
        const nextSig = `${data.count}:${data.latestUpdatedAt ?? ""}:${data.maxChallanNo}`;
        if (nextSig !== lastSignatureRef.current) {
          lastSignatureRef.current = nextSig;
          setSyncStatus("syncing");
          await callbackRef.current();
          if (active) {
            setSyncStatus(channel ? "realtime" : "live");
          }
        }
      } catch {
        // Ignore transient network hiccups
      }
    };

    const intervalId = window.setInterval(checkSync, pollIntervalMs);
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void checkSync();
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      if (bc) bc.close();
      if (supabaseClient && channel) {
        supabaseClient.removeChannel(channel);
      }
    };
  }, [pollIntervalMs]);

  return { syncStatus, updateKnownSignature, broadcastLocalChange };
}
