import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { challengerLeagues, challengerPlayers } from "@/db/schema";
import {
  LichessApiError,
  LichessRateLimitError,
  fetchLichessUser,
} from "@/lib/lichess";
import { checkAndRecordRegistrationRateLimit } from "@/lib/rate-limit";
import { getCurrentReigningKing } from "@/lib/throne";
import { registerPlayerSchema } from "@/lib/tournament-rules";

const uuidSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

  const [league] = await db
    .select()
    .from(challengerLeagues)
    .where(eq(challengerLeagues.id, leagueId))
    .limit(1);

  if (!league) {
    return NextResponse.json({ error: "Ligue introuvable." }, { status: 404 });
  }

  if (league.status !== "inscriptions") {
    return NextResponse.json(
      { error: "Les inscriptions pour cette ligue sont fermées." },
      { status: 409 }
    );
  }

  if (league.registrationClosesAt.getTime() <= Date.now()) {
    return NextResponse.json(
      { error: "La date limite d'inscription pour cette ligue est dépassée." },
      { status: 409 }
    );
  }

  const registered = await db
    .select({
      id: challengerPlayers.id,
      lichessUsername: challengerPlayers.lichessUsername,
    })
    .from(challengerPlayers)
    .where(eq(challengerPlayers.leagueId, leagueId))
    .orderBy(asc(challengerPlayers.createdAt));

  const normalizedInput = parsed.data.lichessUsername.toLowerCase();
  const reigningKing = await getCurrentReigningKing();
  const excludedKingUsername =
    reigningKing?.lichessUsername ??
    league.reigningKingUsername?.toLowerCase() ??
    null;

  if (excludedKingUsername && normalizedInput === excludedKingUsername) {
    return NextResponse.json(
      {
        error:
          "En tant que Roi en titre, vous êtes déjà qualifié d'office pour défendre votre trône contre le vainqueur de la Ligue des Challengers.",
      },
      { status: 403 }
    );
  }

  if (registered.some((p) => p.lichessUsername === normalizedInput)) {
    return NextResponse.json(
      { error: "Cet identifiant Lichess est déjà inscrit à cette ligue." },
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
  if (excludedKingUsername && canonicalId === excludedKingUsername) {
    return NextResponse.json(
      {
        error:
          "En tant que Roi en titre, vous êtes déjà qualifié d'office pour défendre votre trône contre le vainqueur de la Ligue des Challengers.",
      },
      { status: 403 }
    );
  }

  const [duplicate] = await db
    .select({ id: challengerPlayers.id })
    .from(challengerPlayers)
    .where(
      and(
        eq(challengerPlayers.leagueId, leagueId),
        eq(challengerPlayers.lichessUsername, canonicalId)
      )
    )
    .limit(1);

  if (duplicate) {
    return NextResponse.json(
      { error: "Cet identifiant Lichess est déjà inscrit à cette ligue." },
      { status: 409 }
    );
  }

  const [created] = await db
    .insert(challengerPlayers)
    .values({
      leagueId,
      displayName: parsed.data.displayName,
      lichessUsername: canonicalId,
      lichessUsernameDisplay: lichessUser.username,
    })
    .returning({
      id: challengerPlayers.id,
      displayName: challengerPlayers.displayName,
      lichessUsername: challengerPlayers.lichessUsername,
      lichessUsernameDisplay: challengerPlayers.lichessUsernameDisplay,
      createdAt: challengerPlayers.createdAt,
    });

  return NextResponse.json(
    {
      player: created,
      autoStarted: false,
      totalRounds: 0,
      launchError: null,
    },
    { status: 201 }
  );
}
