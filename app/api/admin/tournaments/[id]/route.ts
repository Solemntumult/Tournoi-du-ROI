import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { auditLogs, games, matches, syncStates, tournaments } from "@/db/schema";
import { isAdminAuthenticated } from "@/lib/auth";
import { cancelChallenge } from "@/lib/lichess";
import { getNoShowKeysForGame } from "@/lib/no-show";
import { getPauseKey } from "@/lib/sync";

const uuidSchema = z.string().uuid();

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  const { id: tournamentId } = await context.params;
  if (!uuidSchema.safeParse(tournamentId).success) {
    return NextResponse.json(
      { error: "Identifiant de tournoi invalide." },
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

  const [tournament] = await db
    .select({
      id: tournaments.id,
      name: tournaments.name,
      status: tournaments.status,
    })
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .limit(1);

  if (!tournament) {
    return NextResponse.json({ error: "Tournoi introuvable." }, { status: 404 });
  }

  // Annule au mieux les défis Lichess encore ouverts avant suppression.
  const tournamentMatches = await db
    .select({ id: matches.id })
    .from(matches)
    .where(eq(matches.tournamentId, tournamentId));

  if (tournamentMatches.length > 0) {
    const openGames = await db
      .select({
        id: games.id,
        status: games.status,
        lichessGameId: games.lichessGameId,
      })
      .from(games)
      .where(
        inArray(
          games.matchId,
          tournamentMatches.map((m) => m.id)
        )
      );

    const noShowKeys = openGames.flatMap((g) => getNoShowKeysForGame(g.id));
    if (noShowKeys.length > 0) {
      await db.delete(syncStates).where(inArray(syncStates.key, noShowKeys));
    }

    for (const game of openGames) {
      if (game.status !== "creee" || !game.lichessGameId) continue;
      try {
        await cancelChallenge(game.lichessGameId);
      } catch {
        // Best effort : ne bloque pas la suppression en base.
      }
    }
  }

  await db.delete(syncStates).where(eq(syncStates.key, getPauseKey(tournamentId)));
  await db.delete(tournaments).where(eq(tournaments.id, tournamentId));

  await db.insert(auditLogs).values({
    tournamentId: null,
    action: "delete_tournament",
    entityType: "tournament",
    entityId: tournamentId,
    reason: null,
    details: {
      name: tournament.name,
      previousStatus: tournament.status,
    },
  });

  return NextResponse.json({ ok: true, deletedId: tournamentId });
}
