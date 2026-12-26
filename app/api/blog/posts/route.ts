import { NextResponse } from "next/server";
import { z } from "zod";
import { requireDb } from "@/db";
import { blogPosts, blogVotes } from "@/db/schema";
import {
  fetchLichessGamePgn,
  parseChessUrlInfo,
  parsePgnTimeline,
} from "@/lib/chess-pgn";
import { getClubActor, normalizeSafeExternalUrl } from "@/lib/club-auth";
import { BLOG_CATEGORIES } from "@/lib/community-data";
import { checkAndRecordActionRateLimit } from "@/lib/rate-limit";

const allowedCategories = BLOG_CATEGORIES.map((c) => c.value) as [
  string,
  ...string[],
];

const createPostSchema = z.object({
  title: z
    .string()
    .trim()
    .min(4, "Le titre doit contenir au moins 4 caractères.")
    .max(140, "Le titre ne doit pas dépasser 140 caractères."),
  category: z.enum(allowedCategories),
  content: z
    .string()
    .trim()
    .min(6, "Le contenu doit contenir au moins 6 caractères.")
    .max(8000, "Le texte ne doit pas dépasser 8 000 caractères."),
  externalUrl: z.string().trim().max(400).optional().nullable(),
  pgn: z.string().trim().max(20000).optional().nullable(),
});

export async function POST(request: Request) {
  const actor = await getClubActor();
  if (!actor) {
    return NextResponse.json(
      { error: "Connectez-vous avec le Pass Club EPAC pour publier." },
      { status: 401 }
    );
  }

  const allowed = await checkAndRecordActionRateLimit(
    request,
    "rate_limit_blog_post",
    "blog_post",
    10,
    10 * 60 * 1000
  );
  if (!allowed) {
    return NextResponse.json(
      { error: "Trop de publications en peu de temps. Réessayez plus tard." },
      { status: 429 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = createPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
      { status: 400 }
    );
  }

  const cleanUrl = parsed.data.externalUrl?.trim()
    ? normalizeSafeExternalUrl(parsed.data.externalUrl)
    : null;
  if (parsed.data.externalUrl?.trim() && !cleanUrl) {
    return NextResponse.json(
      { error: "Le lien externe doit commencer par https:// ou http://." },
      { status: 400 }
    );
  }

  let effectivePgn = parsed.data.pgn?.trim() || null;
  if (!effectivePgn && cleanUrl) {
    const info = parseChessUrlInfo(cleanUrl);
    if (info.lichessGameId) {
      effectivePgn = await fetchLichessGamePgn(info.lichessGameId);
    }
  }

  if (effectivePgn && !parsePgnTimeline(effectivePgn)) {
    return NextResponse.json(
      { error: "Le PGN joint à la publication n'est pas valide." },
      { status: 400 }
    );
  }

  const db = requireDb();
  const [inserted] = await db
    .insert(blogPosts)
    .values({
      title: parsed.data.title,
      category: parsed.data.category,
      content: parsed.data.content,
      externalUrl: cleanUrl,
      pgn: effectivePgn,
      authorName: actor.displayName,
      authorPseudo: actor.pseudo,
      isAdminAuthor: actor.isAdmin,
      voteScore: 1,
      commentCount: 0,
    })
    .returning();

  await db
    .insert(blogVotes)
    .values({
      postId: inserted.id,
      voterKey: actor.voterKey,
      value: 1,
    })
    .onConflictDoNothing();

  return NextResponse.json({ ok: true, post: inserted }, { status: 201 });
}
