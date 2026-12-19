import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createAdminSessionToken,
  getAdminCookieOptions,
  isAdminAuthConfigured,
  verifyAdminPassword,
} from "@/lib/auth";

const loginSchema = z.object({
  password: z.string().min(1, "Veuillez saisir le mot de passe."),
});

export async function POST(request: Request) {
  const config = isAdminAuthConfigured();
  if (!config.passwordConfigured || !config.secretConfigured) {
    return NextResponse.json(
      {
        error:
          "Authentification administrateur non configurée (ADMIN_PASSWORD ou SESSION_SECRET manquant).",
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Requête JSON invalide." },
      { status: 400 }
    );
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Mot de passe requis." },
      { status: 400 }
    );
  }

  if (!verifyAdminPassword(parsed.data.password)) {
    return NextResponse.json(
      { error: "Mot de passe incorrect." },
      { status: 401 }
    );
  }

  const token = createAdminSessionToken();
  const response = NextResponse.json({ ok: true });
  response.cookies.set({ ...getAdminCookieOptions(), value: token });
  return response;
}
