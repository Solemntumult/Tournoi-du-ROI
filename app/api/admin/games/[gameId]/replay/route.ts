import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  auditLogs,
  games,
  matches,
  players,
  syncStates,
  tournaments,
} from "@/db/schema";
import { isAdminAuthenticated } from "@/lib/auth";
import { PHASE_LABELS } from "@/lib/bracket";
import {
  LichessApiError,
  LichessRateLimitError,
  cancelChallenge,
  createOpenChallenge,
} from "@/lib/lichess";
import { getNoShowKeysForGame } from "@/lib/no-show";

const uuidSchema = z.string().uuid();

const replaySchema = z.object({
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

  const parsed = replaySchema.safeParse(body);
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

  if (
    game.status === "creee" ||
    game.status === "en_cours" ||
    game.status === "a_creer"
  ) {
    return NextResponse.json(
      {
        error:
          "Cette partie n'est pas encore terminée. Seul un match déjà joué (ou annulé/expiré) peut être relancé.",
      },
      { status: 409 }
    );
  }

  const [parentMatch] = await db
    .select()
    .from(matches)
    .where(eq(matches.id, game.matchId))
    .limit(1);

  if (!parentMatch) {
    return NextResponse.json({ error: "Match introuvable." }, { status: 404 });
  }

  const [tournament] = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.id, parentMatch.tournamentId))
    .limit(1);

  if (!tournament) {
    return NextResponse.json(
      { error: "Tournoi introuvable." },
      { status: 404 }
    );
  }

  const playerRows = await db
    .select()
    .from(players)
    .where(eq(players.tournamentId, tournament.id));

  const playerMap = new Map(playerRows.map((p) => [p.id, p]));
  const white = playerMap.get(game.whitePlayerId);
  const black = playerMap.get(game.blackPlayerId);
  if (!white || !black) {
    return NextResponse.json(
      { error: "Joueurs de la partie introuvables." },
      { status: 404 }
    );
  }

  // Phase finale : vérifie que le tour suivant n'a pas déjà commencé avant
  // de toucher à quoi que ce soit.
  if (
    parentMatch.phase !== "poule" &&
    parentMatch.status === "termine" &&
    parentMatch.winnerId &&
    parentMatch.nextMatchId
  ) {
    const [nextGame] = await db
      .select({ id: games.id })
      .from(games)
      .where(eq(games.matchId, parentMatch.nextMatchId))
      .limit(1);

    if (nextGame) {
      return NextResponse.json(
        {
          error:
            "Impossible de relancer : le tour suivant a déjà commencé. Corrigez d'abord ce tour suivant.",
        },
        { status: 409 }
      );
    }
  }

  const clockLimitSeconds = game.isArmageddon
    ? tournament.armageddonLimitSeconds
    : tournament.clockLimitSeconds;
  const clockIncrementSeconds = game.isArmageddon
    ? tournament.armageddonIncrementSeconds
    : tournament.clockIncrementSeconds;

  const expiresAtMs =
    Date.now() + tournament.roundWindowHours * 60 * 60 * 1000;

  const challengeName =
    parentMatch.phase === "poule"
      ? `Phase des poules - Match n°${parentMatch.round}`
      : `${PHASE_LABELS[parentMatch.phase] ?? parentMatch.phase} - ${
          game.isArmageddon ? "Armageddon" : `Partie ${game.gameNumber}`
        }`;

  let challenge;
  try {
    challenge = await createOpenChallenge({
      whiteUsername: white.lichessUsernameDisplay,
      blackUsername: black.lichessUsernameDisplay,
      clockLimitSeconds,
      clockIncrementSeconds,
      rated: tournament.rated,
      expiresAtMs,
      name: challengeName,
    });
  } catch (err) {
    if (err instanceof LichessRateLimitError) {
      return NextResponse.json(
        { error: err.message },
        { status: 429 }
      );
    }
    if (err instanceof LichessApiError) {
      return NextResponse.json(
        { error: "Impossible de créer le nouveau défi Lichess." },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { error: "Erreur lors de la création du défi Lichess." },
      { status: 502 }
    );
  }

  const now = new Date();

  const previous = {
    status: game.status,
    result: game.result,
    lichessGameId: game.lichessGameId,
    lichessStatus: game.lichessStatus,
    matchStatus: parentMatch.status,
    matchWinnerId: parentMatch.winnerId,
    tournamentStatus: tournament.status,
  };

  const revertedNextMatchId: string | null =
    parentMatch.phase !== "poule" &&
    parentMatch.status === "termine" &&
    parentMatch.winnerId
      ? parentMatch.nextMatchId
      : null;

  // Annule l'ancien défi s'il était encore ouvert côté Lichess (expiré/annulé).
  if (
    game.lichessGameId &&
    (game.status === "expiree" || game.status === "annulee")
  ) {
    try {
      await cancelChallenge(game.lichessGameId);
    } catch {
      // Best effort : l'ancien défi n'est peut-être plus annulable.
    }
  }

  await db
    .update(games)
    .set({
      lichessGameId: challenge.id,
      lichessUrl: challenge.url,
      lichessStatus: "created",
      status: "creee",
      result: null,
      expiresAt: new Date(expiresAtMs),
      updatedAt: now,
    })
    .where(eq(games.id, game.id));

  await db
    .delete(syncStates)
    .where(inArray(syncStates.key, getNoShowKeysForGame(game.id)));

  await db
    .update(matches)
    .set({ status: "en_cours", winnerId: null, updatedAt: now })
    .where(eq(matches.id, parentMatch.id));

  if (revertedNextMatchId && parentMatch.nextMatchSlot) {
    const nextUpdate =
      parentMatch.nextMatchSlot === "a"
        ? { playerAId: null, winnerId: null, status: "a_jouer" as const, updatedAt: now }
        : { playerBId: null, winnerId: null, status: "a_jouer" as const, updatedAt: now };

    await db
      .update(matches)
      .set(nextUpdate)
      .where(eq(matches.id, revertedNextMatchId));
  } else if (
    parentMatch.phase !== "poule" &&
    parentMatch.status === "termine" &&
    tournament.status === "termine"
  ) {
    await db
      .update(tournaments)
      .set({ status: "phase_finale", updatedAt: now })
      .where(eq(tournaments.id, tournament.id));
  }

  await db.insert(auditLogs).values({
    tournamentId: parentMatch.tournamentId,
    action: "manual_replay",
    entityType: "game",
    entityId: game.id,
    reason: parsed.data.reason,
    details: {
      matchId: parentMatch.id,
      phase: parentMatch.phase,
      gameNumber: game.gameNumber,
      previous,
      next: {
        lichessGameId: challenge.id,
        lichessUrl: challenge.url,
        expiresAt: new Date(expiresAtMs).toISOString(),
        revertedNextMatchId,
      },
    },
  });

  return NextResponse.json({
    ok: true,
    gameId: game.id,
    lichessGameId: challenge.id,
    lichessUrl: challenge.url,
  });
}
