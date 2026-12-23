"use client";

import FingerprintJS from "@fingerprintjs/fingerprintjs";

let cachedVisitorId: string | null = null;

function computeFallbackBrowserFingerprint(): string {
  try {
    const signals = [
      navigator.userAgent || "",
      navigator.language || "",
      navigator.platform || "",
      String(navigator.hardwareConcurrency || ""),
      `${window.screen?.width || 0}x${window.screen?.height || 0}x${window.screen?.colorDepth || 0}`,
      Intl.DateTimeFormat().resolvedOptions().timeZone || "",
    ].join("|");

    let h1 = 0x811c9dc5;
    let h2 = 0x1b873593;
    for (let i = 0; i < signals.length; i++) {
      const c = signals.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619);
      h2 = Math.imul(h2 ^ c, 2246822507);
    }
    const partA = (h1 >>> 0).toString(16).padStart(8, "0");
    const partB = (h2 >>> 0).toString(16).padStart(8, "0");
    return `fp_${partA}${partB}`;
  } catch {
    return "fp_browser_session";
  }
}

export async function getDeviceFingerprint(): Promise<string> {
  if (typeof window === "undefined") {
    return "server-render";
  }

  if (cachedVisitorId) {
    return cachedVisitorId;
  }

  try {
    const fp = await FingerprintJS.load();
    const result = await fp.get();
    if (result?.visitorId) {
      cachedVisitorId = result.visitorId;
      return result.visitorId;
    }
  } catch (error) {
    console.warn("FingerprintJS SDK fallback triggered:", error);
  }

  cachedVisitorId = computeFallbackBrowserFingerprint();
  return cachedVisitorId;
}
