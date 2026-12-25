import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { challengerLeagues, throneDuels } from "@/db/schema";
import { isAdminAuthenticated } from "@/lib/auth";
import { startThroneDuel } from "@/lib/duel-sync";
import { loadLeagueOverview } from "@/lib/league-data";
import { createDuelSchema } from "@/lib/league-schedule";
import {
  LichessApiError,
  LichessRateLimitError,
  fetchLichessUser,
} from "@/lib/lichess";
import { getCurrentReigningKing } from "@/lib/throne";

export async function POST(request: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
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

  const parsed = createDuelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Paramètres invalides." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const reigningKing = await getCurrentReigningKing();

  const kingName = data.kingDisplayName ?? reigningKing?.displayName ?? null;
  const kingUsernameInput =
    data.kingLichessUsername ?? reigningKing?.lichessUsernameDisplay ?? null;
  const sourceTournamentId = reigningKing?.sourceTournamentId ?? null;

  let challengerName = data.challengerDisplayName ?? null;
  let challengerUsernameInput = data.challengerLichessUsername ?? null;

  if (data.leagueId) {
    const [existingLinked] = await db
      .select({ id: throneDuels.id })
      .from(throneDuels)
      .where(eq(throneDuels.leagueId, data.leagueId))
      .limit(1);

    if (existingLinked) {
      return NextResponse.json(
        { error: "Un Duel pour le Trône existe déjà pour cette ligue." },
        { status: 409 }
      );
    }

    const [league] = await db
      .select()
      .from(challengerLeagues)
      .where(eq(challengerLeagues.id, data.leagueId))
      .limit(1);

    if (!league) {
      return NextResponse.json(
        { error: "Ligue de référence introuvable." },
        { status: 404 }
      );
    }

    if (league.status !== "terminee") {
      return NextResponse.json(
        {
          error:
            "La Ligue des Challengers doit être terminée avant de créer le Duel pour le Trône.",
        },
        { status: 409 }
      );
    }

    const overview = await loadLeagueOverview(data.leagueId);
    const winner = overview?.standings[0];
    if (!winner) {
      return NextResponse.json(
        { error: "Aucun vainqueur trouvé dans cette ligue." },
        { status: 400 }
      );
    }

    if (!challengerName) challengerName = winner.displayName;
    if (!challengerUsernameInput) {
      challengerUsernameInput = winner.lichessUsernameDisplay;
    }
  }

  if (!kingName || !kingUsernameInput) {
    return NextResponse.json(
      {
        error:
          "Aucun Roi en titre n'est encore couronné. Terminez un Tournoi du Roi ou renseignez le nom et le pseudo Lichess du Roi.",
      },
      { status: 400 }
    );
  }

  if (!challengerName || !challengerUsernameInput) {
    return NextResponse.json(
      {
        error:
          "Veuillez renseigner le Challenger (ou lier une Ligue des Challengers terminée).",
      },
      { status: 400 }
    );
  }

  let kingUser;
  let challengerUser;
  try {
    kingUser = await fetchLichessUser(kingUsernameInput);
    challengerUser = await fetchLichessUser(challengerUsernameInput);
  } catch (err) {
    if (err instanceof LichessRateLimitError) {
      return NextResponse.json(
        { error: "Limite de débit Lichess atteinte. Réessayez dans 1 minute." },
        { status: 429 }
      );
    }
    if (err instanceof LichessApiError) {
      return NextResponse.json(
        { error: "Impossible de vérifier les comptes Lichess pour le moment." },
        { status: 502 }
      );
    }
    throw err;
  }

  if (!kingUser || kingUser.disabled) {
    return NextResponse.json(
      { error: `Le compte Lichess du Roi (« ${kingUsernameInput} ») est introuvable ou désactivé.` },
      { status: 400 }
    );
  }
  if (!challengerUser || challengerUser.disabled) {
    return NextResponse.json(
      {
        error: `Le compte Lichess du Challenger (« ${challengerUsernameInput} ») est introuvable ou désactivé.`,
      },
      { status: 400 }
    );
  }

  if (kingUser.id.toLowerCase() === challengerUser.id.toLowerCase()) {
    return NextResponse.json(
      { error: "Le Roi et le Challenger doivent avoir deux comptes Lichess distincts." },
      { status: 400 }
    );
  }

  const [created] = await db
    .insert(throneDuels)
    .values({
      title: data.title,
      leagueId: data.leagueId ?? null,
      sourceTournamentId,
      kingDisplayName: kingName,
      kingLichessUsername: kingUser.id.toLowerCase(),
      kingLichessUsernameDisplay: kingUser.username,
      challengerDisplayName: challengerName,
      challengerLichessUsername: challengerUser.id.toLowerCase(),
      challengerLichessUsernameDisplay: challengerUser.username,
      clockLimitSeconds: data.clockMinutes * 60,
      clockIncrementSeconds: data.clockIncrementSeconds,
      armageddonLimitSeconds: data.armageddonMinutes * 60,
      armageddonIncrementSeconds: data.armageddonIncrementSeconds,
      rated: data.rated,
      roundWindowHours: data.roundWindowHours,
      scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null,
      status: "en_attente",
    })
    .returning();

  let startResult = null;
  if (data.startImmediately && created) {
    try {
      startResult = await startThroneDuel(created.id);
    } catch {
      startResult = null;
    }
  }

  return NextResponse.json(
    {
      duel: created,
      started: Boolean(startResult?.started),
      createdChallenges: startResult?.createdChallenges ?? 0,
    },
    { status: 201 }
  );
}
