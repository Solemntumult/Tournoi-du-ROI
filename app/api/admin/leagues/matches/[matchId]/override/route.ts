import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { auditLogs, challengerMatches, syncStates } from "@/db/schema";
import { isAdminAuthenticated } from "@/lib/auth";
import { getLeagueNoShowKeysForMatch } from "@/lib/league-data";
import { syncLeague } from "@/lib/league-sync";
import { cancelChallenge } from "@/lib/lichess";

const uuidSchema = z.string().uuid();

const overrideSchema = z.object({
  result: z.enum(["white", "black", "draw"]),
  reason: z
    .string()
    .trim()
    .min(5, "Veuillez indiquer un motif d'au moins 5 caractères.")
    .max(300, "Le motif ne peut pas dépasser 300 caractères."),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ matchId: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  const { matchId } = await context.params;
  if (!uuidSchema.safeParse(matchId).success) {
    return NextResponse.json(
      { error: "Identifiant de match invalide." },
      { status: 400 }
    );
  }

  const db = getDb();
  if (!db) {
    return NextResponse.json(
      { error: "Base de données non configurée." },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Requête JSON invalide." },
      { status: 400 }
    );
  }

  const parsed = overrideSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
      { status: 400 }
    );
  }

  const [match] = await db
    .select()
    .from(challengerMatches)
    .where(eq(challengerMatches.id, matchId))
    .limit(1);

  if (!match) {
    return NextResponse.json({ error: "Match introuvable." }, { status: 404 });
  }

  if (match.status === "creee" && match.lichessGameId) {
    try {
      await cancelChallenge(match.lichessGameId);
    } catch {
      // Best effort.
    }
  }

  const previous = {
    status: match.status,
    result: match.result,
    lichessStatus: match.lichessStatus,
  };

  await db
    .update(challengerMatches)
    .set({
      status: "terminee",
      result: parsed.data.result,
      lichessStatus: "manual_override",
      updatedAt: new Date(),
    })
    .where(eq(challengerMatches.id, match.id));

  await db
    .delete(syncStates)
    .where(inArray(syncStates.key, getLeagueNoShowKeysForMatch(match.id)));

  await db.insert(auditLogs).values({
    tournamentId: null,
    action: "league_manual_override",
    entityType: "league_match",
    entityId: match.id,
    reason: parsed.data.reason,
    details: {
      leagueId: match.leagueId,
      roundNumber: match.roundNumber,
      previous,
      next: { status: "terminee", result: parsed.data.result },
    },
  });

  // Vérifie si cette journée / la ligue est désormais terminée.
  await syncLeague(match.leagueId, { force: true }).catch(() => null);

  return NextResponse.json({
    ok: true,
    matchId: match.id,
    result: parsed.data.result,
  });
}
