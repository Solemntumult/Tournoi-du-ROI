import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { players, tournaments } from "@/db/schema";
import {
  LichessApiError,
  LichessRateLimitError,
  fetchLichessUser,
} from "@/lib/lichess";
import { checkAndRecordRegistrationRateLimit } from "@/lib/rate-limit";
import { drawTournamentGroups, isTournamentPaused } from "@/lib/sync";
import { registerPlayerSchema } from "@/lib/tournament-rules";

const uuidSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

  const allowed = await checkAndRecordRegistrationRateLimit(request);
  if (!allowed) {
    return NextResponse.json(
      {
        error:
          "Trop de tentatives d'inscription. Veuillez patienter quelques minutes avant de réessayer.",
      },
      { status: 429 }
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

  const parsed = registerPlayerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
      { status: 400 }
    );
  }

  const [tournament] = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .limit(1);

  if (!tournament) {
    return NextResponse.json({ error: "Tournoi introuvable." }, { status: 404 });
  }

  if (tournament.status !== "inscriptions") {
    return NextResponse.json(
      { error: "Les inscriptions pour ce tournoi sont fermées." },
      { status: 409 }
    );
  }

  const registeredPlayers = await db
    .select({
      id: players.id,
      lichessUsername: players.lichessUsername,
    })
    .from(players)
    .where(eq(players.tournamentId, tournamentId))
    .orderBy(asc(players.createdAt));

  if (registeredPlayers.length >= tournament.playerCount) {
    return NextResponse.json(
      { error: "Ce tournoi est complet." },
      { status: 409 }
    );
  }

  const normalizedInput = parsed.data.lichessUsername.toLowerCase();
  if (registeredPlayers.some((p) => p.lichessUsername === normalizedInput)) {
    return NextResponse.json(
      { error: "Cet identifiant Lichess est déjà inscrit à ce tournoi." },
      { status: 409 }
    );
  }

  let lichessUser;
  try {
    lichessUser = await fetchLichessUser(parsed.data.lichessUsername);
  } catch (err) {
    if (err instanceof LichessRateLimitError) {
      return NextResponse.json(
        {
          error:
            "Lichess limite temporairement les requêtes. Veuillez réessayer dans une minute.",
        },
        { status: 429 }
      );
    }
    if (err instanceof LichessApiError) {
      return NextResponse.json(
        {
          error:
            "Impossible de vérifier ce compte auprès de Lichess pour le moment.",
        },
        { status: 502 }
      );
    }
    throw err;
  }

  if (!lichessUser) {
    return NextResponse.json(
      {
        error: `Le compte Lichess « ${parsed.data.lichessUsername} » est introuvable.`,
      },
      { status: 400 }
    );
  }

  if (lichessUser.disabled) {
    return NextResponse.json(
      { error: "Ce compte Lichess est désactivé ou fermé." },
      { status: 400 }
    );
  }

  if (lichessUser.tosViolation) {
    return NextResponse.json(
      {
        error:
          "Ce compte Lichess présente une violation des conditions d'utilisation et ne peut pas participer.",
      },
      { status: 400 }
    );
  }

  const canonicalId = lichessUser.id.toLowerCase();
  const [duplicate] = await db
    .select({ id: players.id })
    .from(players)
    .where(
      and(
        eq(players.tournamentId, tournamentId),
        eq(players.lichessUsername, canonicalId)
      )
    )
    .limit(1);

  if (duplicate) {
    return NextResponse.json(
      { error: "Cet identifiant Lichess est déjà inscrit à ce tournoi." },
      { status: 409 }
    );
  }

  const [created] = await db
    .insert(players)
    .values({
      tournamentId,
      displayName: parsed.data.displayName,
      lichessUsername: canonicalId,
      lichessUsernameDisplay: lichessUser.username,
    })
    .returning({
      id: players.id,
      displayName: players.displayName,
      lichessUsername: players.lichessUsername,
      lichessUsernameDisplay: players.lichessUsernameDisplay,
      createdAt: players.createdAt,
    });

  // Lancement automatique dès que le dernier joueur prévu est inscrit,
  // sauf si une date/heure de début future est planifiée.
  let autoStarted = false;
  let waitingForStartAt: string | null = null;
  let createdChallenges = 0;
  let roundOpenError: string | null = null;

  const totalAfterInsert = await db
    .select({ id: players.id })
    .from(players)
    .where(eq(players.tournamentId, tournamentId));

  if (totalAfterInsert.length >= tournament.playerCount) {
    if (tournament.startsAt && tournament.startsAt.getTime() > Date.now()) {
      waitingForStartAt = tournament.startsAt.toISOString();
    } else if (await isTournamentPaused(tournamentId)) {
      roundOpenError = "Le tournoi est actuellement en pause.";
    } else {
      try {
        const startResult = await drawTournamentGroups(tournamentId, {
          allowIncomplete: false,
        });
        autoStarted = startResult.drawn;
        createdChallenges = startResult.createdChallenges;
        roundOpenError = startResult.roundOpenError;
      } catch (err) {
        roundOpenError =
          err instanceof Error
            ? err.message
            : "Le lancement automatique sera repris au prochain chargement.";
      }
    }
  }

  return NextResponse.json(
    {
      player: created,
      autoStarted,
      waitingForStartAt,
      createdChallenges,
      roundOpenError,
    },
    { status: 201 }
  );
}
