import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { challengerLeagues } from "@/db/schema";
import { isAdminAuthenticated } from "@/lib/auth";
import {
  LEAGUE_MIN_PLAYERS,
  createLeagueSchema,
  getMaxPlayersForRounds,
  planLeagueScheduleDates,
} from "@/lib/league-schedule";
import { getCurrentReigningKing } from "@/lib/throne";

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

  const parsed = createLeagueSchema.safeParse(body);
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
  const reigningKing = await getCurrentReigningKing();
  const uniqueDays = Array.from(new Set(data.matchDays));

  const plan = planLeagueScheduleDates({
    playerCount: LEAGUE_MIN_PLAYERS,
    startsAt: new Date(data.startsAt),
    endsAt: new Date(data.endsAt),
    matchDays: uniqueDays,
    matchTimeHour: data.matchTimeHour,
    matchTimeMinute: data.matchTimeMinute,
    timezoneOffsetMinutes: data.timezoneOffsetMinutes,
    allowDoubleHeader: data.allowDoubleHeader,
    gracePeriodMinutes: data.gracePeriodMinutes,
    roundWindowHours: data.roundWindowHours,
  });

  if (!plan.valid) {
    return NextResponse.json(
      { error: plan.reason ?? "Calendrier irréalisable sur cette période." },
      { status: 400 }
    );
  }

  const [created] = await db
    .insert(challengerLeagues)
    .values({
      name: data.name,
      status: "inscriptions",
      maxPlayers: 0, // Inscriptions ouvertes jusqu'à la date limite (pas de plafond fixe)
      clockLimitSeconds: data.clockMinutes * 60,
      clockIncrementSeconds: data.clockIncrementSeconds,
      rated: data.rated,
      registrationClosesAt: new Date(data.registrationClosesAt),
      startsAt: new Date(data.startsAt),
      endsAt: new Date(data.endsAt),
      matchDays: uniqueDays,
      matchTimeHour: data.matchTimeHour,
      matchTimeMinute: data.matchTimeMinute,
      timezoneOffsetMinutes: data.timezoneOffsetMinutes,
      allowDoubleHeader: data.allowDoubleHeader,
      gracePeriodMinutes: data.gracePeriodMinutes,
      roundWindowHours: data.roundWindowHours,
      reigningKingName: reigningKing?.displayName ?? null,
      reigningKingUsername: reigningKing?.lichessUsernameDisplay ?? null,
    })
    .returning();

  return NextResponse.json(
    {
      league: created,
      maxCapacityRounds: plan.maxCapacityRounds,
      suggestedMaxPlayers: getMaxPlayersForRounds(plan.maxCapacityRounds),
      doubleHeaderDaysCount: plan.doubleHeaderDaysCount,
    },
    { status: 201 }
  );
}
