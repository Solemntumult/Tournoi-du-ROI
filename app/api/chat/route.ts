import { NextResponse } from "next/server";
import { z } from "zod";
import { requireDb } from "@/db";
import { chatMessages } from "@/db/schema";
import { getClubActor, loadPublicClubSettings } from "@/lib/club-auth";
import { loadRecentChatMessages } from "@/lib/community-data";
import { checkAndRecordActionRateLimit } from "@/lib/rate-limit";

const messageSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Le message ne peut pas être vide.")
    .max(600, "Le message ne doit pas dépasser 600 caractères."),
});

export async function GET() {
  const [actor, settings] = await Promise.all([
    getClubActor(),
    loadPublicClubSettings(),
  ]);

  if (!actor && !settings.communityPublicRead) {
    return NextResponse.json(
      { error: "Espace réservé aux membres du club." },
      { status: 401 }
    );
  }

  const loaded = await loadRecentChatMessages(80);
  return NextResponse.json({
    messages: loaded.messages.map((m) => ({
      ...m,
      createdAt: m.createdAt.toISOString(),
    })),
  });
}

export async function POST(request: Request) {
  const actor = await getClubActor();
  if (!actor) {
    return NextResponse.json(
      { error: "Connectez-vous avec le Pass Club EPAC pour participer au tchat." },
      { status: 401 }
    );
  }

  const allowed = await checkAndRecordActionRateLimit(
    request,
    "rate_limit_chat",
    "chat_message",
    25,
    60 * 1000
  );
  if (!allowed) {
    return NextResponse.json(
      { error: "Trop de messages envoyés en quelques secondes." },
      { status: 429 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = messageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Message invalide." },
      { status: 400 }
    );
  }

  const db = requireDb();
  const [inserted] = await db
    .insert(chatMessages)
    .values({
      authorName: actor.displayName,
      authorPseudo: actor.pseudo,
      isAdminAuthor: actor.isAdmin,
      body: parsed.data.body,
    })
    .returning();

  return NextResponse.json(
    {
      ok: true,
      message: {
        ...inserted,
        createdAt: inserted.createdAt.toISOString(),
      },
    },
    { status: 201 }
  );
}
