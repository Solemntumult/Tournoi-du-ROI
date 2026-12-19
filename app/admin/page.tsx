import { desc, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { matches, players, tournaments } from "@/db/schema";
import { isAdminAuthConfigured, isAdminAuthenticated } from "@/lib/auth";
import {
  AdminDashboard,
  type AdminTournamentSummary,
} from "@/components/AdminDashboard";
import { AdminLoginForm } from "@/components/AdminLoginForm";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const authConfig = isAdminAuthConfigured();
  const authenticated = await isAdminAuthenticated();

  if (!authenticated) {
    return (
      <AdminLoginForm
        configured={authConfig.passwordConfigured && authConfig.secretConfigured}
      />
    );
  }

  let items: AdminTournamentSummary[] = [];
  const db = getDb();
  if (db) {
    const rows = await db
      .select({
        id: tournaments.id,
        name: tournaments.name,
        status: tournaments.status,
        playerCount: tournaments.playerCount,
        groupCount: tournaments.groupCount,
        qualifiersPerGroup: tournaments.qualifiersPerGroup,
        clockLimitSeconds: tournaments.clockLimitSeconds,
        clockIncrementSeconds: tournaments.clockIncrementSeconds,
        currentGroupRound: tournaments.currentGroupRound,
        registeredCount: sql<number>`(select count(*)::int from ${players} where ${players.tournamentId} = ${tournaments.id})`,
        maxGroupRound: sql<number>`coalesce((select max(${matches.round})::int from ${matches} where ${matches.tournamentId} = ${tournaments.id} and ${matches.phase} = 'poule'), 0)`,
        pendingGroupMatches: sql<number>`(select count(*)::int from ${matches} where ${matches.tournamentId} = ${tournaments.id} and ${matches.phase} = 'poule' and ${matches.status} not in ('termine', 'annule'))`,
      })
      .from(tournaments)
      .orderBy(desc(tournaments.createdAt));

    items = rows;
  }

  return <AdminDashboard tournaments={items} />;
}
