import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdminAuthenticated } from "@/lib/auth";
import { isDatabaseConfigured } from "@/db";
import { syncAllActiveTournaments, syncTournament } from "@/lib/sync";

const syncBodySchema = z
  .object({
    tournamentId: z.string().uuid().optional(),
    force: z.boolean().optional().default(false),
  })
  .optional();

export async function POST(request: Request) {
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

  const parsed = syncBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Paramètres invalides." }, { status: 400 });
  }

  const wantsForce = parsed.data?.force ?? false;
  const force = wantsForce ? await isAdminAuthenticated() : false;

  if (parsed.data?.tournamentId) {
    const result = await syncTournament(parsed.data.tournamentId, { force });
    return NextResponse.json(result, {
      status: result.rateLimited ? 429 : 200,
    });
  }

  const results = await syncAllActiveTournaments();
  return NextResponse.json({ synced: true, results });
}
