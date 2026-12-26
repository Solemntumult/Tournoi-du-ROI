import crypto from "node:crypto";
import { and, gt, sql } from "drizzle-orm";
import { requireDb } from "@/db";
import { auditLogs } from "@/db/schema";

const REGISTER_RATE_LIMIT_MAX = 10;
const REGISTER_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Extrait et hache l'adresse IP du client afin de ne pas stocker d'IP en clair.
 */
export function getClientIpHash(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const raw = forwarded?.split(",")[0]?.trim() || realIp?.trim() || "unknown";
  const secret = process.env.SESSION_SECRET ?? "rate-limit-fallback";
  return crypto
    .createHmac("sha256", secret)
    .update(raw)
    .digest("hex")
    .slice(0, 24);
}

/**
 * Limitation de débit générique serverless appuyée sur audit_log.
 */
export async function checkAndRecordActionRateLimit(
  request: Request,
  actionKey: string,
  entityType: string,
  maxRequests: number,
  windowMs: number
): Promise<boolean> {
  const db = requireDb();
  const ipHash = getClientIpHash(request);
  const windowStart = new Date(Date.now() - windowMs);

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(auditLogs)
    .where(
      and(
        sql`${auditLogs.action} = ${actionKey}`,
        sql`${auditLogs.entityId} = ${ipHash}`,
        gt(auditLogs.createdAt, windowStart)
      )
    );

  const recentCount = countRow?.count ?? 0;
  if (recentCount >= maxRequests) {
    return false;
  }

  await db.insert(auditLogs).values({
    action: actionKey,
    entityType,
    entityId: ipHash,
    reason: null,
    details: null,
  });

  return true;
}

/**
 * Limitation de débit serverless (sans mémoire serveur) pour les inscriptions,
 * appuyée sur PostgreSQL (audit_log avec action = 'rate_limit_register').
 */
export async function checkAndRecordRegistrationRateLimit(
  request: Request
): Promise<boolean> {
  return checkAndRecordActionRateLimit(
    request,
    "rate_limit_register",
    "registration",
    REGISTER_RATE_LIMIT_MAX,
    REGISTER_RATE_LIMIT_WINDOW_MS
  );
}
