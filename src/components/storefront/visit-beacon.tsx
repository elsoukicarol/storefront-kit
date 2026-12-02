"use client";

import { useEffect } from "react";

const KEY = "visit:last";

/**
 * Counts this browser once per UTC day (see /api/visit). Skipped when the
 * shopper asks not to be tracked.
 */
export function VisitBeacon() {
  useEffect(() => {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (nav.doNotTrack === "1" || nav.globalPrivacyControl) return;
    const today = new Date().toISOString().slice(0, 10);
    try {
      if (localStorage.getItem(KEY) === today) return;
      localStorage.setItem(KEY, today);
    } catch {
      // No storage: the server-side cookie still dedupes.
    }
    void fetch("/api/visit", { method: "POST", keepalive: true }).catch(() => {});
  }, []);
  return null;
}
