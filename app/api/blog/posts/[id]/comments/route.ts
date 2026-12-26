import { and, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireDb } from "@/db";
import { blogComments, blogPosts } from "@/db/schema";
import { getClubActor } from "@/lib/club-auth";
import { checkAndRecordActionRateLimit } from "@/lib/rate-limit";

const uuidSchema = z.string().uuid();
const commentSchema = z.object({
  content: z
    .string()
    .trim()
    .min(2, "Le commentaire doit contenir au moins 2 caractères.")
    .max(2500, "Le commentaire ne doit pas dépasser 2 500 caractères."),
  parentId: z.string().uuid().optional().nullable(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await getClubActor();
  if (!actor) {
    return NextResponse.json(
      { error: "Connectez-vous avec le Pass Club EPAC pour commenter." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const allowed = await checkAndRecordActionRateLimit(
    request,
    "rate_limit_blog_comment",
    "blog_comment",
    20,
    10 * 60 * 1000
  );
  if (!allowed) {
    return NextResponse.json(
      { error: "Trop de commentaires envoyés. Patientez un moment." },
      { status: 429 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = commentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Commentaire invalide." },
      { status: 400 }
    );
  }

  const db = requireDb();
  const [post] = await db
    .select({ id: blogPosts.id })
    .from(blogPosts)
    .where(eq(blogPosts.id, id))
    .limit(1);

  if (!post) {
    return NextResponse.json({ error: "Article introuvable." }, { status: 404 });
  }

  const parentId = parsed.data.parentId ?? null;
  if (parentId) {
    const [parent] = await db
      .select({ id: blogComments.id })
      .from(blogComments)
      .where(and(eq(blogComments.id, parentId), eq(blogComments.postId, id)))
      .limit(1);
    if (!parent) {
      return NextResponse.json(
        { error: "Commentaire parent introuvable." },
        { status: 404 }
      );
    }
  }

  const [inserted] = await db
    .insert(blogComments)
    .values({
      postId: id,
      parentId,
      authorName: actor.displayName,
      authorPseudo: actor.pseudo,
      isAdminAuthor: actor.isAdmin,
      content: parsed.data.content,
    })
    .returning();

  const [countRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(blogComments)
    .where(eq(blogComments.postId, id));

  await db
    .update(blogPosts)
    .set({ commentCount: countRow?.total ?? 0 })
    .where(eq(blogPosts.id, id));

  return NextResponse.json({ ok: true, comment: inserted }, { status: 201 });
}
