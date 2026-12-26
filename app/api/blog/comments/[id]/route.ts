import { eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireDb } from "@/db";
import { blogComments, blogPosts } from "@/db/schema";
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
    .delete(blogComments)
    .where(eq(blogComments.id, id))
    .returning({ id: blogComments.id, postId: blogComments.postId });

  if (!deleted) {
    return NextResponse.json({ error: "Commentaire introuvable." }, { status: 404 });
  }

  const [countRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(blogComments)
    .where(eq(blogComments.postId, deleted.postId));

  await db
    .update(blogPosts)
    .set({ commentCount: countRow?.total ?? 0 })
    .where(eq(blogPosts.id, deleted.postId));

  return NextResponse.json({ ok: true });
}
