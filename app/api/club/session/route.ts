import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseConfigured } from "@/db";
import {
  CLUB_COOKIE_NAME,
  createClubSessionToken,
  getClubCookieOptions,
  loadAdminClubSettings,
  verifyClubAccessCode,
} from "@/lib/club-auth";
import { checkAndRecordActionRateLimit } from "@/lib/rate-limit";

const loginSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Le nom doit contenir au moins 2 caractères.")
    .max(50, "Le nom ne doit pas dépasser 50 caractères."),
  pseudo: z
    .string()
    .trim()
    .min(2, "Le pseudo doit contenir au moins 2 caractères.")
    .max(30, "Le pseudo ne doit pas dépasser 30 caractères."),
  accessCode: z.string().trim().min(1, "Veuillez saisir le Pass Club."),
});

export async function POST(request: Request) {
  const settings = await loadAdminClubSettings();
  if (!settings.hasAccessCode) {
    return NextResponse.json(
      {
        error:
          "Le Pass Club EPAC n'est pas encore configuré par l'organisateur.",
      },
      { status: 503 }
    );
  }

  if (isDatabaseConfigured()) {
    const allowed = await checkAndRecordActionRateLimit(
      request,
      "rate_limit_club_login",
      "club_session",
      15,
      10 * 60 * 1000
    ).catch(() => true);

    if (!allowed) {
      return NextResponse.json(
        { error: "Trop de tentatives. Réessayez dans quelques minutes." },
        { status: 429 }
      );
    }
  }

  const body = await request.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
      { status: 400 }
    );
  }

  const valid = await verifyClubAccessCode(parsed.data.accessCode);
  if (!valid) {
    return NextResponse.json(
      { error: "Code d'accès du club incorrect." },
      { status: 401 }
    );
  }

  try {
    const token = createClubSessionToken(
      parsed.data.displayName,
      parsed.data.pseudo
    );
    const response = NextResponse.json({
      ok: true,
      member: {
        displayName: parsed.data.displayName,
        pseudo: parsed.data.pseudo,
      },
    });
    const opts = getClubCookieOptions();
    response.cookies.set(opts.name, token, opts);
    return response;
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Erreur de configuration.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(CLUB_COOKIE_NAME, "", {
    path: "/",
    maxAge: 0,
  });
  return response;
}
