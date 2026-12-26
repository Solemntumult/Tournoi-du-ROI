import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  challengerLeagues,
  challengerPlayers,
  challengerRounds,
  matches,
  players,
  throneDuels,
  tournaments,
} from "@/db/schema";
import { isAdminAuthConfigured, isAdminAuthenticated } from "@/lib/auth";
import { loadAdminClubSettings } from "@/lib/club-auth";
import { getPausedDuelIds } from "@/lib/duel-sync";
import { getPausedLeagueIds } from "@/lib/league-sync";
import { getPausedTournamentIds } from "@/lib/sync";
import { getCurrentReigningKing } from "@/lib/throne";
import { AdminClubSection } from "@/components/AdminClubSection";
import {
  AdminDashboard,
  type AdminTournamentSummary,
} from "@/components/AdminDashboard";
import {
  AdminLeaguesDuelsSection,
  type AdminDuelSummary,
  type AdminLeagueSummary,
} from "@/components/AdminLeaguesDuelsSection";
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
  let leagueItems: AdminLeagueSummary[] = [];
  let duelItems: AdminDuelSummary[] = [];
  let reigningKing: { displayName: string; lichessUsernameDisplay: string } | null =
    null;

  const clubSettings = await loadAdminClubSettings();

  const db = getDb();
  if (db) {
    const [
      tournamentRows,
      playerCounts,
      groupMatchStats,
      leagueRows,
      leaguePlayerRows,
      leagueRoundStats,
      duelRows,
      king,
    ] = await Promise.all([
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
      db
        .select()
        .from(challengerLeagues)
        .orderBy(desc(challengerLeagues.createdAt)),
      db
        .select({
          id: challengerPlayers.id,
          leagueId: challengerPlayers.leagueId,
          displayName: challengerPlayers.displayName,
          lichessUsernameDisplay: challengerPlayers.lichessUsernameDisplay,
        })
        .from(challengerPlayers),
      db
        .select({
          leagueId: challengerRounds.leagueId,
          totalRounds: sql<number>`count(*)::int`,
        })
        .from(challengerRounds)
        .groupBy(challengerRounds.leagueId),
      db.select().from(throneDuels).orderBy(desc(throneDuels.createdAt)),
      getCurrentReigningKing(),
    ]);

    if (king) {
      reigningKing = {
        displayName: king.displayName,
        lichessUsernameDisplay: king.lichessUsernameDisplay,
      };
    }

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

    const [pausedIds, pausedLeagueIds, pausedDuelIds] = await Promise.all([
      getPausedTournamentIds(tournamentRows.map((row) => row.id)),
      getPausedLeagueIds(leagueRows.map((row) => row.id)),
      getPausedDuelIds(duelRows.map((row) => row.id)),
    ]);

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

    const leaguePlayerCountMap = new Map<string, number>();
    const leaguePlayerById = new Map<
      string,
      { displayName: string; lichessUsernameDisplay: string }
    >();
    for (const p of leaguePlayerRows) {
      leaguePlayerCountMap.set(
        p.leagueId,
        (leaguePlayerCountMap.get(p.leagueId) ?? 0) + 1
      );
      leaguePlayerById.set(p.id, {
        displayName: p.displayName,
        lichessUsernameDisplay: p.lichessUsernameDisplay,
      });
    }
    const roundCountByLeague = new Map(
      leagueRoundStats.map((r) => [r.leagueId, Number(r.totalRounds) || 0])
    );
    const linkedLeagueIds = new Set(
      duelRows.map((d) => d.leagueId).filter((id): id is string => Boolean(id))
    );

    leagueItems = leagueRows.map((l) => {
      const champ = l.championPlayerId
        ? leaguePlayerById.get(l.championPlayerId) ?? null
        : null;
      return {
        id: l.id,
        name: l.name,
        status: l.status,
        maxPlayers: l.maxPlayers,
        registeredCount: leaguePlayerCountMap.get(l.id) ?? 0,
        clockLimitSeconds: l.clockLimitSeconds,
        clockIncrementSeconds: l.clockIncrementSeconds,
        currentRound: l.currentRound,
        totalRounds: roundCountByLeague.get(l.id) ?? 0,
        startsAt: l.startsAt.toISOString(),
        endsAt: l.endsAt.toISOString(),
        isPaused: pausedLeagueIds.has(l.id),
        championName: champ?.displayName ?? null,
        championUsername: champ?.lichessUsernameDisplay ?? null,
        hasLinkedDuel: linkedLeagueIds.has(l.id),
      };
    });

    duelItems = duelRows.map((d) => ({
      id: d.id,
      title: d.title,
      status: d.status,
      kingDisplayName: d.kingDisplayName,
      kingLichessUsernameDisplay: d.kingLichessUsernameDisplay,
      challengerDisplayName: d.challengerDisplayName,
      challengerLichessUsernameDisplay: d.challengerLichessUsernameDisplay,
      clockLimitSeconds: d.clockLimitSeconds,
      clockIncrementSeconds: d.clockIncrementSeconds,
      scheduledAt: d.scheduledAt ? d.scheduledAt.toISOString() : null,
      winnerDisplayName: d.winnerDisplayName,
      isPaused: pausedDuelIds.has(d.id),
    }));
  }

  return (
    <div className="space-y-12">
      <AdminDashboard tournaments={items} />
      <AdminLeaguesDuelsSection
        leagues={leagueItems}
        duels={duelItems}
        reigningKing={reigningKing}
      />
      <AdminClubSection settings={clubSettings} />
    </div>
  );
}
