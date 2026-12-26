import { NextResponse } from "next/server";
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  auditLogs,
  syncStates,
  throneDuelGames,
  throneDuels,
} from "@/db/schema";
import { isAdminAuthenticated } from "@/lib/auth";
import { getDuelNoShowKeysForGame } from "@/lib/duel-data";
import { cancelChallenge } from "@/lib/lichess";
import { DUEL_REGULAR_GAMES, evaluateSeries } from "@/lib/series";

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
    .from(throneDuelGames)
    .where(eq(throneDuelGames.id, gameId))
    .limit(1);

  if (!game) {
    return NextResponse.json({ error: "Partie introuvable." }, { status: 404 });
  }

  const [duel] = await db
    .select()
    .from(throneDuels)
    .where(eq(throneDuels.id, game.duelId))
    .limit(1);

  if (!duel) {
    return NextResponse.json({ error: "Duel introuvable." }, { status: 404 });
  }

  if (game.status === "creee" && game.lichessGameId) {
    try {
      await cancelChallenge(game.lichessGameId);
    } catch {
      // Best effort.
    }
  }

  const previous = {
    status: game.status,
    result: game.result,
    lichessStatus: game.lichessStatus,
  };

  await db
    .update(throneDuelGames)
    .set({
      status: "terminee",
      result: parsed.data.result,
      lichessStatus: "manual_override",
      updatedAt: new Date(),
    })
    .where(eq(throneDuelGames.id, game.id));

  await db
    .delete(syncStates)
    .where(inArray(syncStates.key, getDuelNoShowKeysForGame(game.id)));

  const allGames = await db
    .select()
    .from(throneDuelGames)
    .where(eq(throneDuelGames.duelId, duel.id))
    .orderBy(asc(throneDuelGames.gameNumber));

  const evaluation = evaluateSeries(
    allGames.map((g) => ({
      gameNumber: g.gameNumber,
      isArmageddon: g.isArmageddon,
      whitePlayerId: g.whiteSide,
      blackPlayerId: g.blackSide,
      status: g.status,
      result: g.result,
    })),
    "king",
    "challenger",
    DUEL_REGULAR_GAMES
  );

  if (evaluation.isComplete && evaluation.winnerId) {
    const winnerSide =
      evaluation.winnerId === "challenger" ? "challenger" : "king";
    const now = new Date();
    await db
      .update(throneDuels)
      .set({
        status: "termine",
        winnerSide,
        winnerDisplayName:
          winnerSide === "king"
            ? duel.kingDisplayName
            : duel.challengerDisplayName,
        winnerLichessUsername:
          winnerSide === "king"
            ? duel.kingLichessUsername
            : duel.challengerLichessUsername,
        winnerLichessUsernameDisplay:
          winnerSide === "king"
            ? duel.kingLichessUsernameDisplay
            : duel.challengerLichessUsernameDisplay,
        crownedAt: duel.crownedAt ?? now,
        updatedAt: now,
      })
      .where(eq(throneDuels.id, duel.id));
  } else {
    await db
      .update(throneDuels)
      .set({
        status: "en_cours",
        winnerSide: null,
        winnerDisplayName: null,
        winnerLichessUsername: null,
        winnerLichessUsernameDisplay: null,
        crownedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(throneDuels.id, duel.id));
  }

  await db.insert(auditLogs).values({
    tournamentId: null,
    action: "duel_manual_override",
    entityType: "duel_game",
    entityId: game.id,
    reason: parsed.data.reason,
    details: {
      duelId: duel.id,
      gameNumber: game.gameNumber,
      previous,
      next: { status: "terminee", result: parsed.data.result },
    },
  });

  return NextResponse.json({
    ok: true,
    gameId: game.id,
    result: parsed.data.result,
  });
}
