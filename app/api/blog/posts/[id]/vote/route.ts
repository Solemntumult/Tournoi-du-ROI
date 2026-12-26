import { and, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireDb } from "@/db";
import { blogPosts, blogVotes } from "@/db/schema";
import { getClubActor } from "@/lib/club-auth";

const uuidSchema = z.string().uuid();
const voteSchema = z.object({
  value: z.union([z.literal(1), z.literal(-1)]),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await getClubActor();
  if (!actor) {
    return NextResponse.json(
      { error: "Connectez-vous avec le Pass Club EPAC pour voter." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = voteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Vote invalide." }, { status: 400 });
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

  const [existing] = await db
    .select()
    .from(blogVotes)
    .where(
      and(eq(blogVotes.postId, id), eq(blogVotes.voterKey, actor.voterKey))
    )
    .limit(1);

  let myVote: 1 | -1 | 0 = parsed.data.value;

  if (existing && existing.value === parsed.data.value) {
    await db.delete(blogVotes).where(eq(blogVotes.id, existing.id));
    myVote = 0;
  } else if (existing) {
    await db
      .update(blogVotes)
      .set({ value: parsed.data.value })
      .where(eq(blogVotes.id, existing.id));
  } else {
    await db.insert(blogVotes).values({
      postId: id,
      voterKey: actor.voterKey,
      value: parsed.data.value,
    });
  }

  const [sumRow] = await db
    .select({ total: sql<number>`coalesce(sum(${blogVotes.value}), 0)::int` })
    .from(blogVotes)
    .where(eq(blogVotes.postId, id));

  const nextScore = sumRow?.total ?? 0;
  await db
    .update(blogPosts)
    .set({ voteScore: nextScore })
    .where(eq(blogPosts.id, id));

  return NextResponse.json({ ok: true, voteScore: nextScore, myVote });
}
