import { NextResponse } from "next/server";
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { auditLogs, games, matches, syncStates, tournaments } from "@/db/schema";
import { isAdminAuthenticated } from "@/lib/auth";
import { getNoShowKeysForGame } from "@/lib/no-show";
import { evaluateSeries } from "@/lib/series";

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
  context: { params: Promise<{ gameId: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  const { gameId } = await context.params;
  if (!uuidSchema.safeParse(gameId).success) {
    return NextResponse.json(
      { error: "Identifiant de partie invalide." },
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

  const [game] = await db
    .select()
    .from(games)
    .where(eq(games.id, gameId))
    .limit(1);

  if (!game) {
    return NextResponse.json({ error: "Partie introuvable." }, { status: 404 });
  }

  const [parentMatch] = await db
    .select()
    .from(matches)
    .where(eq(matches.id, game.matchId))
    .limit(1);

  if (!parentMatch) {
    return NextResponse.json({ error: "Match introuvable." }, { status: 404 });
  }

  const previous = {
    status: game.status,
    result: game.result,
    lichessStatus: game.lichessStatus,
  };

  await db
    .update(games)
    .set({
      status: "terminee",
      result: parsed.data.result,
      lichessStatus: "manual_override",
      updatedAt: new Date(),
    })
    .where(eq(games.id, game.id));

  await db
    .delete(syncStates)
    .where(inArray(syncStates.key, getNoShowKeysForGame(game.id)));

  if (parentMatch.phase === "poule") {
    const winnerId =
      parsed.data.result === "white"
        ? game.whitePlayerId
        : parsed.data.result === "black"
          ? game.blackPlayerId
          : null;

    await db
      .update(matches)
      .set({
        status: "termine",
        winnerId,
        updatedAt: new Date(),
      })
      .where(eq(matches.id, parentMatch.id));
  } else if (parentMatch.playerAId && parentMatch.playerBId) {
    const seriesGames = await db
      .select()
      .from(games)
      .where(eq(games.matchId, parentMatch.id))
      .orderBy(asc(games.gameNumber));

    const evaluation = evaluateSeries(
      seriesGames,
      parentMatch.playerAId,
      parentMatch.playerBId
    );

    if (evaluation.isComplete && evaluation.winnerId) {
      await db
        .update(matches)
        .set({
          status: "termine",
          winnerId: evaluation.winnerId,
          updatedAt: new Date(),
        })
        .where(eq(matches.id, parentMatch.id));

      if (parentMatch.nextMatchId && parentMatch.nextMatchSlot) {
        const updateNext =
          parentMatch.nextMatchSlot === "a"
            ? { playerAId: evaluation.winnerId, updatedAt: new Date() }
            : { playerBId: evaluation.winnerId, updatedAt: new Date() };
        await db
          .update(matches)
          .set(updateNext)
          .where(eq(matches.id, parentMatch.nextMatchId));
      } else if (parentMatch.phase === "finale") {
        await db
          .update(tournaments)
          .set({ status: "termine", updatedAt: new Date() })
          .where(eq(tournaments.id, parentMatch.tournamentId));
      }
    } else {
      await db
        .update(matches)
        .set({
          status: "en_cours",
          winnerId: null,
          updatedAt: new Date(),
        })
        .where(eq(matches.id, parentMatch.id));
    }
  }

  await db.insert(auditLogs).values({
    tournamentId: parentMatch.tournamentId,
    action: "manual_override",
    entityType: "game",
    entityId: game.id,
    reason: parsed.data.reason,
    details: {
      matchId: parentMatch.id,
      phase: parentMatch.phase,
      gameNumber: game.gameNumber,
      previous,
      next: {
        status: "terminee",
        result: parsed.data.result,
      },
    },
  });

  return NextResponse.json({
    ok: true,
    gameId: game.id,
    result: parsed.data.result,
  });
}
