import { NextResponse } from "next/server";
import { z } from "zod";
import { requireDb } from "@/db";
import { sharedGames } from "@/db/schema";
import {
  fetchLichessGamePgn,
  parseChessUrlInfo,
  parsePgnTimeline,
} from "@/lib/chess-pgn";
import { getClubActor } from "@/lib/club-auth";
import { checkAndRecordActionRateLimit } from "@/lib/rate-limit";

const createGameSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Le titre doit contenir au moins 3 caractères.")
    .max(100, "Le titre ne doit pas dépasser 100 caractères."),
  gameUrl: z.string().trim().max(400).optional().nullable(),
  pgn: z.string().trim().max(20000).optional().nullable(),
  eventContext: z.string().trim().max(80).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export async function POST(request: Request) {
  const actor = await getClubActor();
  if (!actor) {
    return NextResponse.json(
      { error: "Connectez-vous avec le Pass Club EPAC pour publier une partie." },
      { status: 401 }
    );
  }

  const allowed = await checkAndRecordActionRateLimit(
    request,
    "rate_limit_shared_game",
    "shared_game",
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
  const parsed = createGameSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
      { status: 400 }
    );
  }

  const urlInfo = parseChessUrlInfo(parsed.data.gameUrl);
  if (!urlInfo.valid) {
    return NextResponse.json(
      { error: "Le lien de la partie doit être une URL http:// ou https:// valide." },
      { status: 400 }
    );
  }

  let effectivePgn = parsed.data.pgn?.trim() || "";
  if (!effectivePgn && urlInfo.lichessGameId) {
    const fetched = await fetchLichessGamePgn(urlInfo.lichessGameId);
    if (fetched) {
      effectivePgn = fetched;
    }
  }

  if (!effectivePgn) {
    return NextResponse.json(
      {
        error:
          urlInfo.platform === "chesscom"
            ? "Pour une partie Chess.com, collez également le PGN (menu Partager → PGN) afin d'afficher le mini-échiquier."
            : "Renseignez un lien Lichess valide ou collez le PGN de la partie.",
      },
      { status: 400 }
    );
  }

  const timeline = parsePgnTimeline(effectivePgn);
  if (!timeline) {
    return NextResponse.json(
      { error: "Le format PGN fourni n'a pas pu être lu correctement." },
      { status: 400 }
    );
  }

  const db = requireDb();
  const [inserted] = await db
    .insert(sharedGames)
    .values({
      title: parsed.data.title,
      sourcePlatform: urlInfo.platform,
      gameUrl: urlInfo.normalizedUrl,
      pgn: effectivePgn,
      whitePlayer: timeline.white,
      blackPlayer: timeline.black,
      result: timeline.result,
      eventContext: parsed.data.eventContext?.trim() || timeline.event || null,
      notes: parsed.data.notes?.trim() || null,
      authorName: actor.displayName,
      authorPseudo: actor.pseudo,
      isAdminAuthor: actor.isAdmin,
    })
    .returning();

  return NextResponse.json({ ok: true, game: inserted }, { status: 201 });
}
