import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseConfigured } from "@/db";
import { isAdminAuthenticated } from "@/lib/auth";
import { startThroneDuel } from "@/lib/duel-sync";

const uuidSchema = z.string().uuid();

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  const { id: duelId } = await context.params;
  if (!uuidSchema.safeParse(duelId).success) {
    return NextResponse.json(
      { error: "Identifiant de duel invalide." },
      { status: 400 }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Base de données non configurée." },
      { status: 503 }
    );
  }

  try {
    const result = await startThroneDuel(duelId);
    if (result.alreadyStarted) {
      return NextResponse.json(
        { error: "Ce duel a déjà démarré." },
        { status: 409 }
      );
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof Error) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
