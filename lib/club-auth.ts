import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/db";
import { clubSettings } from "@/db/schema";
import { isAdminAuthenticated } from "./auth";

export const CLUB_COOKIE_NAME = "tdr_club_session";
const CLUB_SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 jours

export interface ClubMemberSession {
  displayName: string;
  pseudo: string;
  exp: number;
}

export interface ClubActor {
  kind: "admin" | "member";
  displayName: string;
  pseudo: string;
  isAdmin: boolean;
  voterKey: string;
}

export interface PublicClubSettings {
  hasAccessCode: boolean;
  communityPublicRead: boolean;
  whatsappGroupUrl: string | null;
  whatsappChannelUrl: string | null;
}

export interface AdminClubSettings extends PublicClubSettings {
  clubAccessCode: string | null;
  envFallbackActive: boolean;
}

function getSessionSecret(): string | null {
  const secret = process.env.SESSION_SECRET?.trim();
  return secret && secret.length >= 16 ? secret : null;
}

function signPayload(payload: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
}

export function normalizeSafeExternalUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Charge les réglages du club depuis la base (tolérant si la migration n'est
 * pas encore poussée) avec repli sur CLUB_ACCESS_CODE.
 */
export async function loadAdminClubSettings(): Promise<AdminClubSettings> {
  const envCode = process.env.CLUB_ACCESS_CODE?.trim() || null;

  try {
    const db = getDb();
    if (!db) {
      return {
        clubAccessCode: envCode,
        hasAccessCode: Boolean(envCode),
        envFallbackActive: Boolean(envCode),
        communityPublicRead: false,
        whatsappGroupUrl: null,
        whatsappChannelUrl: null,
      };
    }

    const [row] = await db
      .select()
      .from(clubSettings)
      .where(eq(clubSettings.key, "global"))
      .limit(1);

    const dbCode = row?.clubAccessCode?.trim() || null;
    const effectiveCode = dbCode ?? envCode;

    return {
      clubAccessCode: effectiveCode,
      hasAccessCode: Boolean(effectiveCode),
      envFallbackActive: !dbCode && Boolean(envCode),
      communityPublicRead: row?.communityPublicRead ?? false,
      whatsappGroupUrl: normalizeSafeExternalUrl(row?.whatsappGroupUrl),
      whatsappChannelUrl: normalizeSafeExternalUrl(row?.whatsappChannelUrl),
    };
  } catch {
    return {
      clubAccessCode: envCode,
      hasAccessCode: Boolean(envCode),
      envFallbackActive: Boolean(envCode),
      communityPublicRead: false,
      whatsappGroupUrl: null,
      whatsappChannelUrl: null,
    };
  }
}

export async function loadPublicClubSettings(): Promise<PublicClubSettings> {
  const full = await loadAdminClubSettings();
  return {
    hasAccessCode: full.hasAccessCode,
    communityPublicRead: full.communityPublicRead,
    whatsappGroupUrl: full.whatsappGroupUrl,
    whatsappChannelUrl: full.whatsappChannelUrl,
  };
}

export async function verifyClubAccessCode(candidate: string): Promise<boolean> {
  const settings = await loadAdminClubSettings();
  const expected = settings.clubAccessCode;
  if (!expected) return false;

  const candidateHash = crypto.createHash("sha256").update(candidate.trim()).digest();
  const expectedHash = crypto.createHash("sha256").update(expected.trim()).digest();
  return crypto.timingSafeEqual(candidateHash, expectedHash);
}

export function createClubSessionToken(
  displayName: string,
  pseudo: string
): string {
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error(
      "Variable d'environnement SESSION_SECRET absente ou trop courte (minimum 16 caractères)."
    );
  }
  const exp = Math.floor(Date.now() / 1000) + CLUB_SESSION_TTL_SECONDS;
  const payloadJson = JSON.stringify({
    displayName: displayName.trim(),
    pseudo: pseudo.trim(),
    exp,
  });
  const payloadB64 = Buffer.from(payloadJson, "utf8").toString("base64url");
  const signature = signPayload(payloadB64, secret);
  return `${payloadB64}.${signature}`;
}

export function verifyClubSessionToken(
  token: string | undefined
): ClubMemberSession | null {
  if (!token) return null;
  const secret = getSessionSecret();
  if (!secret) return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, signature] = parts;
  if (!payloadB64 || !signature) return null;

  const expectedSig = signPayload(payloadB64, secret);
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as Partial<ClubMemberSession>;
    if (
      typeof parsed.displayName !== "string" ||
      typeof parsed.pseudo !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      displayName: parsed.displayName,
      pseudo: parsed.pseudo,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function getClubCookieOptions() {
  return {
    name: CLUB_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: CLUB_SESSION_TTL_SECONDS,
  };
}

/**
 * Retourne l'acteur authentifié (membre via Pass Club ou administrateur).
 */
export async function getClubActor(): Promise<ClubActor | null> {
  const [isAdmin, cookieStore] = await Promise.all([
    isAdminAuthenticated(),
    cookies(),
  ]);
  const token = cookieStore.get(CLUB_COOKIE_NAME)?.value;
  const member = verifyClubSessionToken(token);

  if (isAdmin) {
    return {
      kind: "admin",
      displayName: member?.displayName ?? "Organisateur EPAC",
      pseudo: member?.pseudo ?? "admin_epac",
      isAdmin: true,
      voterKey: member ? `m:${member.pseudo.toLowerCase()}` : "__admin__",
    };
  }

  if (!member) return null;

  return {
    kind: "member",
    displayName: member.displayName,
    pseudo: member.pseudo,
    isAdmin: false,
    voterKey: `m:${member.pseudo.toLowerCase()}`,
  };
}
