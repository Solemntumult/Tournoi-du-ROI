"use client";

const LOGO_HOLD_KEY = "epac_logo_hold_mode";
export const EPAC_SETTINGS_EVENT = "epac:settings-changed";

export function isLogoHoldModeEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(LOGO_HOLD_KEY) === "1";
  } catch {
    return false;
  }
}

export function setLogoHoldModeEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOGO_HOLD_KEY, enabled ? "1" : "0");
    window.dispatchEvent(new CustomEvent(EPAC_SETTINGS_EVENT));
  } catch {
    // Silencieux si stockage bloqué.
  }
}
