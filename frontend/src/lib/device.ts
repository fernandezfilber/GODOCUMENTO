"use client";

const STORAGE_KEY = "gd_device_fp_v1";

/**
 * Generates a stable browser/device fingerprint identifier sent alongside the
 * server-signed HttpOnly `gd_device` cookie so the backend can recognize the device.
 */
export function getDeviceSignals(): { fingerprint: string; platform: string } {
  if (typeof window === "undefined") {
    return { fingerprint: "ssr-context", platform: "server" };
  }

  const platform = navigator.platform || "Web";

  let cached = window.localStorage.getItem(STORAGE_KEY);
  if (!cached) {
    const signals = [
      navigator.userAgent,
      navigator.language,
      Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      `${window.screen.width}x${window.screen.height}x${window.screen.colorDepth}`,
      String(navigator.hardwareConcurrency || 0),
      platform,
    ].join("|");

    // Deterministic FNV-1a 64-bit style digest combined with a persistent device salt
    let h1 = 0x811c9dc5;
    for (let i = 0; i < signals.length; i++) {
      h1 ^= signals.charCodeAt(i);
      h1 = Math.imul(h1, 0x01000193);
    }
    const randomPart =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID().slice(0, 12)
        : Math.random().toString(36).slice(2, 14);
    cached = `gd_${(h1 >>> 0).toString(16)}_${randomPart}`;
    window.localStorage.setItem(STORAGE_KEY, cached);
  }

  return { fingerprint: cached, platform };
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `idem_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}
