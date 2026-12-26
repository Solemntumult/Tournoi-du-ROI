import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireDb } from "@/db";
import { auditLogs, blogPosts } from "@/db/schema";
import { isAdminAuthenticated } from "@/lib/auth";

const uuidSchema = z.string().uuid();
const patchSchema = z.object({
  pinned: z.boolean(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides." }, { status: 400 });
  }

  const db = requireDb();
  const [updated] = await db
    .update(blogPosts)
    .set({ pinned: parsed.data.pinned, updatedAt: new Date() })
    .where(eq(blogPosts.id, id))
    .returning({ id: blogPosts.id, pinned: blogPosts.pinned });

  if (!updated) {
    return NextResponse.json({ error: "Article introuvable." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, post: updated });
}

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
    .delete(blogPosts)
    .where(eq(blogPosts.id, id))
    .returning({ id: blogPosts.id, title: blogPosts.title });

  if (!deleted) {
    return NextResponse.json({ error: "Article introuvable." }, { status: 404 });
  }

  await db.insert(auditLogs).values({
    action: "delete_blog_post",
    entityType: "blog_post",
    entityId: deleted.id,
    reason: `Suppression de l'article « ${deleted.title} »`,
  });

  return NextResponse.json({ ok: true });
}
