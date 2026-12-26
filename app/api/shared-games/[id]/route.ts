import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireDb } from "@/db";
import { auditLogs, sharedGames } from "@/db/schema";
import { isAdminAuthenticated } from "@/lib/auth";

const uuidSchema = z.string().uuid();

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const db = requireDb();
  const [deleted] = await db
    .delete(sharedGames)
    .where(eq(sharedGames.id, id))
    .returning({ id: sharedGames.id, title: sharedGames.title });

  if (!deleted) {
    return NextResponse.json({ error: "Partie introuvable." }, { status: 404 });
  }

  await db.insert(auditLogs).values({
    action: "delete_shared_game",
    entityType: "shared_game",
    entityId: deleted.id,
    reason: `Suppression de « ${deleted.title} »`,
  });

  return NextResponse.json({ ok: true });
}
