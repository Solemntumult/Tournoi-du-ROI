import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  auditLogs,
  challengerLeagues,
  challengerMatches,
  syncStates,
} from "@/db/schema";
import { isAdminAuthenticated } from "@/lib/auth";
import {
  getLeagueNoShowKeysForMatch,
  getLeaguePauseKey,
} from "@/lib/league-data";
import { cancelChallenge } from "@/lib/lichess";

const uuidSchema = z.string().uuid();

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  const { id: leagueId } = await context.params;
  if (!uuidSchema.safeParse(leagueId).success) {
    return NextResponse.json(
      { error: "Identifiant de ligue invalide." },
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

  const [league] = await db
    .select({
      id: challengerLeagues.id,
      name: challengerLeagues.name,
      status: challengerLeagues.status,
    })
    .from(challengerLeagues)
    .where(eq(challengerLeagues.id, leagueId))
    .limit(1);

  if (!league) {
    return NextResponse.json({ error: "Ligue introuvable." }, { status: 404 });
  }

  const matchRows = await db
    .select({
      id: challengerMatches.id,
      status: challengerMatches.status,
      lichessGameId: challengerMatches.lichessGameId,
    })
    .from(challengerMatches)
    .where(eq(challengerMatches.leagueId, leagueId));

  if (matchRows.length > 0) {
    const noShowKeys = matchRows.flatMap((m) =>
      getLeagueNoShowKeysForMatch(m.id)
    );
    await db.delete(syncStates).where(inArray(syncStates.key, noShowKeys));

    for (const m of matchRows) {
      if (m.status !== "creee" || !m.lichessGameId) continue;
      try {
        await cancelChallenge(m.lichessGameId);
      } catch {
        // Best effort.
      }
    }
  }

  await db
    .delete(syncStates)
    .where(eq(syncStates.key, getLeaguePauseKey(leagueId)));
  await db.delete(challengerLeagues).where(eq(challengerLeagues.id, leagueId));

  await db.insert(auditLogs).values({
    tournamentId: null,
    action: "delete_league",
    entityType: "league",
    entityId: leagueId,
    reason: null,
    details: { name: league.name, previousStatus: league.status },
  });

  return NextResponse.json({ ok: true, deletedId: leagueId });
}
