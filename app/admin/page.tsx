import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { matches, players, tournaments } from "@/db/schema";
import { isAdminAuthConfigured, isAdminAuthenticated } from "@/lib/auth";
import { getPausedTournamentIds } from "@/lib/sync";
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
    const [tournamentRows, playerCounts, groupMatchStats] = await Promise.all([
      db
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
          startsAt: tournaments.startsAt,
        })
        .from(tournaments)
        .orderBy(desc(tournaments.createdAt)),
      db
        .select({
          tournamentId: players.tournamentId,
          count: sql<number>`count(*)::int`,
        })
        .from(players)
        .groupBy(players.tournamentId),
      db
        .select({
          tournamentId: matches.tournamentId,
          maxRound: sql<number>`coalesce(max(${matches.round})::int, 0)`,
          pendingCount: sql<number>`count(*) filter (where ${matches.status} not in ('termine', 'annule'))::int`,
        })
        .from(matches)
        .where(eq(matches.phase, "poule"))
        .groupBy(matches.tournamentId),
    ]);

    const playerCountByTournament = new Map(
      playerCounts.map((row) => [row.tournamentId, Number(row.count) || 0])
    );
    const matchStatsByTournament = new Map(
      groupMatchStats.map((row) => [
        row.tournamentId,
        {
          maxGroupRound: Number(row.maxRound) || 0,
          pendingGroupMatches: Number(row.pendingCount) || 0,
        },
      ])
    );

    const pausedIds = await getPausedTournamentIds(
      tournamentRows.map((row) => row.id)
    );

    items = tournamentRows.map((row) => {
      const stats = matchStatsByTournament.get(row.id);
      return {
        ...row,
        startsAt: row.startsAt ? row.startsAt.toISOString() : null,
        registeredCount: playerCountByTournament.get(row.id) ?? 0,
        maxGroupRound: stats?.maxGroupRound ?? 0,
        pendingGroupMatches: stats?.pendingGroupMatches ?? 0,
        isPaused: pausedIds.has(row.id),
      };
    });
  }

  return <AdminDashboard tournaments={items} />;
}
