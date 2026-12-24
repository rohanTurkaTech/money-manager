"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { getDeviceFingerprint } from "@/lib/fingerprint";

export default function FingerprintTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window === "undefined" || !pathname) return;
    const visitKey = `mm_fp_visit_${pathname}`;
    if (sessionStorage.getItem(visitKey) === "1") return;
    sessionStorage.setItem(visitKey, "1");

    let cancelled = false;
    const timer = setTimeout(() => {
    getDeviceFingerprint()
      .then((visitorId) => {
        if (cancelled) return;
        return fetch("/api/telemetry/fingerprint", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            visitorId,
            eventType: "PAGE_VISIT",
            path: pathname,
          }),
        });
      })
      .catch(() => {});
    }, 1500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pathname]);

  return null;
}
