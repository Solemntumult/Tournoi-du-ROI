import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getDb } from "@/db";
import { tournaments } from "@/db/schema";
import {
  createTournamentSchema,
  getGroupBalanceWarning,
} from "@/lib/tournament-rules";

export async function POST(request: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  const db = getDb();
  if (!db) {
    return NextResponse.json(
      { error: "Base de données non configurée." },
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

  const parsed = createTournamentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Paramètres invalides.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const warning = getGroupBalanceWarning(data.playerCount, data.groupCount);

  const startsAt = data.startsAt ? new Date(data.startsAt) : null;

  const [created] = await db
    .insert(tournaments)
    .values({
      name: data.name,
      status: "inscriptions",
      playerCount: data.playerCount,
      groupCount: data.groupCount,
      qualifiersPerGroup: data.qualifiersPerGroup,
      clockLimitSeconds: data.clockMinutes * 60,
      clockIncrementSeconds: data.clockIncrementSeconds,
      armageddonLimitSeconds: data.armageddonMinutes * 60,
      armageddonIncrementSeconds: data.armageddonIncrementSeconds,
      roundWindowHours: data.roundWindowHours,
      rated: data.rated,
      startsAt,
    })
    .returning();

  return NextResponse.json(
    {
      tournament: created,
      warning,
    },
    { status: 201 }
  );
}
