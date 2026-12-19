import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdminAuthenticated } from "@/lib/auth";
import { isDatabaseConfigured } from "@/db";
import { openGroupRound } from "@/lib/sync";
import { LichessApiError, LichessRateLimitError } from "@/lib/lichess";

const uuidSchema = z.string().uuid();
const bodySchema = z
  .object({
    round: z.coerce.number().int().min(1).max(128).optional(),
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

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Base de données non configurée." },
      { status: 503 }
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

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Paramètres invalides." }, { status: 400 });
  }

  try {
    const result = await openGroupRound(tournamentId, parsed.data?.round);
    return NextResponse.json(result, {
      status: result.rateLimited ? 429 : 200,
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
