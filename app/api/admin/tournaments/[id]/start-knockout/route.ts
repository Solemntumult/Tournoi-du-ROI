import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdminAuthenticated } from "@/lib/auth";
import { isDatabaseConfigured } from "@/db";
import { startKnockoutPhase } from "@/lib/sync";
import { LichessApiError, LichessRateLimitError } from "@/lib/lichess";

const uuidSchema = z.string().uuid();

export async function POST(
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

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Base de données non configurée." },
      { status: 503 }
    );
  }

  try {
    const result = await startKnockoutPhase(tournamentId);
    return NextResponse.json(result, {
      status: result.rateLimited ? 429 : 201,
    });
  } catch (err) {
    if (err instanceof LichessRateLimitError) {
      return NextResponse.json({ error: err.message }, { status: 429 });
    }
    if (err instanceof LichessApiError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    if (err instanceof Error) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
