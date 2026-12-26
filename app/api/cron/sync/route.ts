import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/db";
import { syncAllActiveDuels } from "@/lib/duel-sync";
import { syncAllActiveLeagues } from "@/lib/league-sync";
import { syncAllActiveTournaments } from "@/lib/sync";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
    }
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ ok: false, reason: "DB non configurée." });
  }

  const [results, leagueResults, duelResults] = await Promise.all([
    syncAllActiveTournaments(),
    syncAllActiveLeagues(),
    syncAllActiveDuels(),
  ]);
  return NextResponse.json({
    ok: true,
    count: results.length + leagueResults.length + duelResults.length,
    results,
    leagueResults,
    duelResults,
  });
}
