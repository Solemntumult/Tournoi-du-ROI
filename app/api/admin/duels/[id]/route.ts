import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  auditLogs,
  syncStates,
  throneDuelGames,
  throneDuels,
} from "@/db/schema";
import { isAdminAuthenticated } from "@/lib/auth";
import { getDuelNoShowKeysForGame, getDuelPauseKey } from "@/lib/duel-data";
import { cancelChallenge } from "@/lib/lichess";

const uuidSchema = z.string().uuid();

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  const { id: duelId } = await context.params;
  if (!uuidSchema.safeParse(duelId).success) {
    return NextResponse.json(
      { error: "Identifiant de duel invalide." },
      { status: 400 }
    );
  }

  const db = getDb();
  if (!db) {
    return NextResponse.json(
      { error: "Base de données non configurée." },
      { status: 503 }
    );
  }

  const [duel] = await db
    .select()
    .from(throneDuels)
    .where(eq(throneDuels.id, duelId))
    .limit(1);

  if (!duel) {
    return NextResponse.json({ error: "Duel introuvable." }, { status: 404 });
  }

  const gameRows = await db
    .select()
    .from(throneDuelGames)
    .where(eq(throneDuelGames.duelId, duelId));

  if (gameRows.length > 0) {
    const noShowKeys = gameRows.flatMap((g) => getDuelNoShowKeysForGame(g.id));
    await db.delete(syncStates).where(inArray(syncStates.key, noShowKeys));

    for (const g of gameRows) {
      if (g.status !== "creee" || !g.lichessGameId) continue;
      try {
        await cancelChallenge(g.lichessGameId);
      } catch {
        // Best effort.
      }
    }
  }

  await db
    .delete(syncStates)
    .where(eq(syncStates.key, getDuelPauseKey(duelId)));
  await db.delete(throneDuels).where(eq(throneDuels.id, duelId));

  await db.insert(auditLogs).values({
    tournamentId: null,
    action: "delete_duel",
    entityType: "duel",
    entityId: duelId,
    reason: null,
    details: { title: duel.title, previousStatus: duel.status },
  });

  return NextResponse.json({ ok: true, deletedId: duelId });
}
