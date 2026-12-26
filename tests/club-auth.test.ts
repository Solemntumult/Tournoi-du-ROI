import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createClubSessionToken,
  normalizeSafeExternalUrl,
  verifyClubSessionToken,
} from "../lib/club-auth";

describe("club-auth", () => {
  const originalSecret = process.env.SESSION_SECRET;

  beforeEach(() => {
    process.env.SESSION_SECRET = "test-secret-epac-club-minimum-32-chars";
  });

  afterEach(() => {
    process.env.SESSION_SECRET = originalSecret;
  });

  it("crée et vérifie un jeton de session membre signé", () => {
    const token = createClubSessionToken("Kossi Mensah", "KossiEPAC");
    const parsed = verifyClubSessionToken(token);
    expect(parsed).not.toBeNull();
    expect(parsed?.displayName).toBe("Kossi Mensah");
    expect(parsed?.pseudo).toBe("KossiEPAC");
  });

  it("rejette un jeton altéré ou mal formé", () => {
    const token = createClubSessionToken("Kossi Mensah", "KossiEPAC");
    expect(verifyClubSessionToken(`${token}x`)).toBeNull();
    expect(verifyClubSessionToken("invalid")).toBeNull();
    expect(verifyClubSessionToken(undefined)).toBeNull();
  });

  it("filtre les URL externes dangereuses", () => {
    expect(normalizeSafeExternalUrl("https://chat.whatsapp.com/abc")).toBe(
      "https://chat.whatsapp.com/abc"
    );
    expect(normalizeSafeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeSafeExternalUrl("  ")).toBeNull();
  });
});
