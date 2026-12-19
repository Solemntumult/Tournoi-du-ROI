import { NextResponse } from "next/server";
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { auditLogs, groups, players, tournaments } from "@/db/schema";
import { isAdminAuthenticated } from "@/lib/auth";
import { drawGroups } from "@/lib/groups";
import { computeBracketPlan } from "@/lib/tournament-rules";

const uuidSchema = z.string().uuid();

const drawRequestSchema = z
  .object({
    allowIncomplete: z.boolean().optional().default(false),
  })
  .optional();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  const { id: tournamentId } = await context.params;
  if (!uuidSchema.safeParse(tournamentId).success) {
    return NextResponse.json(
      { error: "Identifiant de tournoi invalide." },
      { status: 400 }
    );
  }

  let body: unknown = {};
  const text = await request.text();
  if (text.trim().length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json(
        { error: "Requête JSON invalide." },
        { status: 400 }
      );
    }
  }

  const parsed = drawRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Paramètres invalides." }, { status: 400 });
  }
  const allowIncomplete = parsed.data?.allowIncomplete ?? false;

  const db = getDb();
  if (!db) {
    return NextResponse.json(
      { error: "Base de données non configurée." },
      { status: 503 }
    );
  }

  const [tournament] = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .limit(1);

  if (!tournament) {
    return NextResponse.json({ error: "Tournoi introuvable." }, { status: 404 });
  }

  if (tournament.status !== "inscriptions") {
    return NextResponse.json(
      { error: "Le tirage des poules a déjà été effectué pour ce tournoi." },
      { status: 409 }
    );
  }

  const existingGroups = await db
    .select({ id: groups.id })
    .from(groups)
    .where(eq(groups.tournamentId, tournamentId))
    .limit(1);

  if (existingGroups.length > 0) {
    return NextResponse.json(
      { error: "Des poules existent déjà pour ce tournoi." },
      { status: 409 }
    );
  }

  const registeredPlayers = await db
    .select()
    .from(players)
    .where(eq(players.tournamentId, tournamentId))
    .orderBy(asc(players.createdAt));

  if (registeredPlayers.length < tournament.groupCount * 2) {
    return NextResponse.json(
      {
        error: `Il faut au moins ${tournament.groupCount * 2} joueurs inscrits pour former ${tournament.groupCount} poules.`,
      },
      { status: 400 }
    );
  }

  if (
    !allowIncomplete &&
    registeredPlayers.length !== tournament.playerCount
  ) {
    return NextResponse.json(
      {
        error: `Seulement ${registeredPlayers.length} joueurs inscrits sur ${tournament.playerCount} prévus. Complétez les inscriptions ou confirmez le lancement anticipé.`,
      },
      { status: 409 }
    );
  }

  const plan = computeBracketPlan(
    registeredPlayers.length,
    tournament.groupCount,
    tournament.qualifiersPerGroup
  );
  if (!plan.valid) {
    return NextResponse.json(
      {
        error:
          plan.reason ??
          "Le nombre de joueurs inscrits ne permet pas de constituer une phase finale valide.",
      },
      { status: 400 }
    );
  }

  const assignments = drawGroups(registeredPlayers, tournament.groupCount);

  const insertedGroups = await db
    .insert(groups)
    .values(
      assignments.map((assignment) => ({
        tournamentId,
        name: assignment.name,
      }))
    )
    .returning();

  const groupByName = new Map(insertedGroups.map((g) => [g.name, g]));

  for (const assignment of assignments) {
    const groupRow = groupByName.get(assignment.name);
    if (!groupRow) continue;
    const playerIds = assignment.players.map((p) => p.id);
    if (playerIds.length > 0) {
      await db
        .update(players)
        .set({ groupId: groupRow.id })
        .where(inArray(players.id, playerIds));
    }
  }

  await db
    .update(tournaments)
    .set({ status: "poules", updatedAt: new Date() })
    .where(eq(tournaments.id, tournamentId));

  await db.insert(auditLogs).values({
    tournamentId,
    action: "draw_groups",
    entityType: "tournament",
    entityId: tournamentId,
    reason: null,
    details: {
      playerCount: registeredPlayers.length,
      groupCount: tournament.groupCount,
      groups: assignments.map((a) => ({
        name: a.name,
        playerIds: a.players.map((p) => p.id),
      })),
    },
  });

  return NextResponse.json({
    ok: true,
    groups: assignments.map((a) => ({
      name: a.name,
      playerCount: a.players.length,
      players: a.players.map((p) => ({
        id: p.id,
        displayName: p.displayName,
        lichessUsernameDisplay: p.lichessUsernameDisplay,
      })),
    })),
  });
}
