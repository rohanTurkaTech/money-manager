"use client";

import FingerprintJS from "@fingerprintjs/fingerprintjs";

let cachedVisitorId: string | null = null;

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
    return "unavailable";
  } catch (error) {
    console.warn("FingerprintJS blocked or failed, using fallback:", error);
    return "unavailable";
  }
}
