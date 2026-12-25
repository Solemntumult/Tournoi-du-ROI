import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseConfigured } from "@/db";
import { isAdminAuthenticated } from "@/lib/auth";
import { setTournamentPaused, syncTournament } from "@/lib/sync";

const uuidSchema = z.string().uuid();
const bodySchema = z.object({
  paused: z.boolean(),
  reason: z.string().trim().max(300).optional(),
});

export async function POST(
  request: Request,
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

  if (!isDatabaseConfigured()) {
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

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Paramètres invalides." },
      { status: 400 }
    );
  }

  try {
    const result = await setTournamentPaused(
      tournamentId,
      parsed.data.paused,
      parsed.data.reason
    );

    let syncResult = null;
    if (!result.paused) {
      try {
        syncResult = await syncTournament(tournamentId, {
          force: true,
          resetExpiredAfterCheck: true,
        });
      } catch {
        // La reprise reste active même si Lichess répond temporairement avec erreur.
        syncResult = null;
      }
    }

    const totalResetExpiredGames =
      result.resetExpiredGames + (syncResult?.resetExpiredGames ?? 0);

    return NextResponse.json({
      ok: true,
      paused: result.paused,
      resetExpiredGames: totalResetExpiredGames,
      syncResult,
    });
  } catch (err) {
    if (err instanceof Error) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
