import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseConfigured } from "@/db";
import { isAdminAuthenticated } from "@/lib/auth";
import { drawTournamentGroups } from "@/lib/sync";

const uuidSchema = z.string().uuid();

const drawRequestSchema = z
  .object({
    allowIncomplete: z.boolean().optional().default(false),
  })
  .optional();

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

  let body: unknown = {};
  const text = await request.text();
  if (text.trim().length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json(
        { error: "Requête JSON invalide." },
        { status: 400 }
      );
    }
  }

  const parsed = drawRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Paramètres invalides." }, { status: 400 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Base de données non configurée." },
      { status: 503 }
    );
  }

  try {
    const result = await drawTournamentGroups(tournamentId, {
      allowIncomplete: parsed.data?.allowIncomplete ?? false,
    });

    if (result.alreadyStarted) {
      return NextResponse.json(
        { error: "Le tirage des poules a déjà été effectué pour ce tournoi." },
        { status: 409 }
      );
    }

    return NextResponse.json({
      ok: true,
      groups: result.groups,
      createdChallenges: result.createdChallenges,
      rateLimited: result.rateLimited,
      roundOpenError: result.roundOpenError,
    });
  } catch (err) {
    if (err instanceof Error) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
