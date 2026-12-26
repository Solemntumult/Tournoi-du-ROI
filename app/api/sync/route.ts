import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdminAuthenticated } from "@/lib/auth";
import { isDatabaseConfigured } from "@/db";
import { syncAllActiveDuels, syncDuel } from "@/lib/duel-sync";
import { syncAllActiveLeagues, syncLeague } from "@/lib/league-sync";
import { syncAllActiveTournaments, syncTournament } from "@/lib/sync";

const syncBodySchema = z
  .object({
    tournamentId: z.string().uuid().optional(),
    leagueId: z.string().uuid().optional(),
    duelId: z.string().uuid().optional(),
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

  if (parsed.data?.leagueId) {
    const result = await syncLeague(parsed.data.leagueId, { force });
    return NextResponse.json(result, {
      status: result.rateLimited ? 429 : 200,
    });
  }

  if (parsed.data?.duelId) {
    const result = await syncDuel(parsed.data.duelId, { force });
    return NextResponse.json(result, {
      status: result.rateLimited ? 429 : 200,
    });
  }

  const results = await syncAllActiveTournaments();
  let rateLimited = results.some((r) => r.result.rateLimited);

  const leagueResults = rateLimited ? [] : await syncAllActiveLeagues();
  rateLimited = rateLimited || leagueResults.some((r) => r.result.rateLimited);

  const duelResults = rateLimited ? [] : await syncAllActiveDuels();
  rateLimited = rateLimited || duelResults.some((r) => r.result.rateLimited);

  return NextResponse.json(
    {
      synced: true,
      rateLimited,
      results,
      leagueResults,
      duelResults,
    },
    { status: rateLimited ? 429 : 200 }
  );
}
