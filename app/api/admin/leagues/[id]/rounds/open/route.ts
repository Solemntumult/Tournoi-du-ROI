import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseConfigured } from "@/db";
import { isAdminAuthenticated } from "@/lib/auth";
import { openDueLeagueRounds } from "@/lib/league-sync";

const uuidSchema = z.string().uuid();
const bodySchema = z
  .object({
    roundNumber: z.coerce.number().int().min(1).optional(),
  })
  .optional();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  const { id: leagueId } = await context.params;
  if (!uuidSchema.safeParse(leagueId).success) {
    return NextResponse.json(
      { error: "Identifiant de ligue invalide." },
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
    return NextResponse.json(
      { error: "Numéro de journée invalide." },
      { status: 400 }
    );
  }

  try {
    const result = await openDueLeagueRounds(leagueId, {
      forceRoundNumber: parsed.data?.roundNumber,
    });
    return NextResponse.json(
      { ok: true, ...result },
      { status: result.rateLimited ? 429 : 200 }
    );
  } catch (err) {
    if (err instanceof Error) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
