import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseConfigured } from "@/db";
import { isAdminAuthenticated } from "@/lib/auth";
import { setLeaguePaused, syncLeague } from "@/lib/league-sync";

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
    const result = await setLeaguePaused(
      leagueId,
      parsed.data.paused,
      parsed.data.reason
    );

    let syncResult = null;
    if (!result.paused) {
      try {
        syncResult = await syncLeague(leagueId, { force: true });
      } catch {
        syncResult = null;
      }
    }

    return NextResponse.json({
      ok: true,
      paused: result.paused,
      resetExpiredMatches: result.resetExpiredMatches,
      syncResult,
    });
  } catch (err) {
    if (err instanceof Error) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
