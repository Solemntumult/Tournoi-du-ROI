import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { isDatabaseConfigured } from "@/db";
import { loadTournamentOverview } from "@/lib/tournament-data";
import {
  TOURNAMENT_STATUS_LABELS,
  computeBracketPlan,
  formatBracketSummary,
  formatClock,
  getGroupBalanceWarning,
  isScheduledInFuture,
} from "@/lib/tournament-rules";
import { AutoSync } from "@/components/AutoSync";
import { ChampionCelebration } from "@/components/ChampionCelebration";
import { KnockoutBracket } from "@/components/KnockoutBracket";
import { LocalDateTime } from "@/components/LocalDateTime";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export default async function TournamentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ details?: string }>;
}) {
  const [{ id }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);
  const showDetails = resolvedSearchParams.details === "1";
  if (!uuidSchema.safeParse(id).success || !isDatabaseConfigured()) {
    notFound();
  }

  const overview = await loadTournamentOverview(id);
  if (!overview) {
    notFound();
  }

  const {
    tournament,
    players,
    playerMap,
    groups,
    knockoutMatches,
    bestThirds,
    qualifiedIds,
    bestThirdIds,
    eliminatedPlayers,
    maxGroupRound,
  } = overview;

  const finalMatch = knockoutMatches.find((m) => m.phase === "finale");
  const champion =
    tournament.status === "termine" && finalMatch?.winnerId
      ? playerMap.get(finalMatch.winnerId) ?? null
      : null;

  if (champion && !showDetails) {
    return (
      <ChampionCelebration
        tournamentId={tournament.id}
        tournamentName={tournament.name}
        winnerName={champion.displayName}
        winnerLichessUsername={champion.lichessUsernameDisplay}
      />
    );
  }

  const isOpen = tournament.status === "inscriptions";
  const isFull = players.length >= tournament.playerCount;
  const startsAtIso = tournament.startsAt
    ? tournament.startsAt.toISOString()
    : null;
  const isScheduledFuture = isScheduledInFuture(tournament.startsAt);
  const syncEnabled =
    tournament.status === "poules" ||
    tournament.status === "phase_finale" ||
    (isOpen && isFull && !isScheduledFuture);

  const effectivePlayerCount =
    groups.length > 0 ? players.length : tournament.playerCount;
  const warning = getGroupBalanceWarning(
    effectivePlayerCount,
    tournament.groupCount
  );
  const bracketSummary = formatBracketSummary(
    effectivePlayerCount,
    tournament.groupCount,
    tournament.qualifiersPerGroup
  );
  const plan =
    groups.length > 0
      ? computeBracketPlan(
          effectivePlayerCount,
          groups.length,
          tournament.qualifiersPerGroup
        )
      : null;

  return (
    <div className="space-y-8">
      <AutoSync tournamentId={tournament.id} enabled={syncEnabled} />

      <section className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
            {TOURNAMENT_STATUS_LABELS[tournament.status] ?? tournament.status}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {tournament.name}
          </h1>
          <p className="text-sm text-ink-secondary tabular-nums">
            {players.length} / {tournament.playerCount} joueurs ·{" "}
            {tournament.groupCount} poules · {bracketSummary}
          </p>
          {startsAtIso && isOpen ? (
            <p className="text-sm font-medium text-ink">
              Début prévu : <LocalDateTime iso={startsAtIso} />
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {champion ? (
            <Link
              href={`/t/${tournament.id}`}
              className="inline-flex items-center rounded-md border border-[#c59b27]/50 bg-page px-3 py-1.5 text-sm font-medium text-[#9b7a1a] hover:bg-muted transition-colors"
            >
              Le Roi du Mois
            </Link>
          ) : null}
          {isOpen && !isFull ? (
            <Link
              href={`/t/${tournament.id}/inscription`}
              className="inline-flex items-center rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover transition-colors"
            >
              S&apos;inscrire au tournoi
            </Link>
          ) : null}
          {groups.length > 0 ? (
            <nav className="flex items-center gap-2 text-sm">
              <span className="rounded-md border border-accent bg-accent px-3 py-1.5 font-medium text-white">
                Classements &amp; Arbre
              </span>
              <Link
                href={`/t/${tournament.id}/matchs`}
                className="rounded-md border border-line bg-surface px-3 py-1.5 text-ink-secondary hover:bg-muted hover:text-ink transition-colors"
              >
                Matchs
              </Link>
            </nav>
          ) : null}
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-line bg-surface px-4 py-3">
          <p className="text-xs text-ink-muted">Cadence des matchs</p>
          <p className="mt-1 text-base font-semibold text-ink tabular-nums">
            {formatClock(
              tournament.clockLimitSeconds,
              tournament.clockIncrementSeconds
            )}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface px-4 py-3">
          <p className="text-xs text-ink-muted">Armageddon</p>
          <p className="mt-1 text-base font-semibold text-ink tabular-nums">
            {formatClock(
              tournament.armageddonLimitSeconds,
              tournament.armageddonIncrementSeconds
            )}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface px-4 py-3">
          <p className="text-xs text-ink-muted">Barème de poule</p>
          <p className="mt-1 text-base font-semibold text-ink tabular-nums">
            3 / 1 / 0
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface px-4 py-3">
          <p className="text-xs text-ink-muted">Journée en cours</p>
          <p className="mt-1 text-base font-semibold text-ink tabular-nums">
            {tournament.currentGroupRound > 0
              ? `${tournament.currentGroupRound}${maxGroupRound > 0 ? ` / ${maxGroupRound}` : ""}`
              : "—"}
          </p>
        </div>
      </section>

      {warning ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          {warning}
        </p>
      ) : null}

      {isOpen && isFull && isScheduledFuture && startsAtIso ? (
        <p className="rounded-md border border-line-strong bg-surface px-4 py-3 text-sm text-ink-secondary">
          Inscriptions complètes ({tournament.playerCount} /{" "}
          {tournament.playerCount}). Le tirage des poules et les matchs
          démarreront automatiquement le{" "}
          <strong className="text-ink">
            <LocalDateTime iso={startsAtIso} />
          </strong>
          .
        </p>
      ) : null}

      {knockoutMatches.length > 0 ? (
        <KnockoutBracket
          matches={knockoutMatches}
          playerMap={playerMap}
          eliminatedPlayers={eliminatedPlayers}
        />
      ) : null}

      {groups.length > 0 ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">
              Poules &amp; Classements
            </h2>
            <span className="text-xs text-ink-muted">
              Départage : points, confrontation directe, victoires
            </span>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {groups.map((group) => (
              <div
                key={group.id}
                className="overflow-hidden rounded-lg border border-line bg-surface"
              >
                <div className="flex items-center justify-between border-b border-line bg-page px-4 py-2.5">
                  <h3 className="text-sm font-semibold text-ink">
                    Poule {group.name}
                  </h3>
                  <span className="text-xs text-ink-muted tabular-nums">
                    {group.players.length} joueurs
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="border-b border-line bg-page/50 text-xs font-medium text-ink-secondary">
                      <tr>
                        <th className="px-3 py-2 w-8">#</th>
                        <th className="px-3 py-2">Joueur</th>
                        <th className="px-2 py-2 text-center">J</th>
                        <th className="px-2 py-2 text-center">V</th>
                        <th className="px-2 py-2 text-center">N</th>
                        <th className="px-2 py-2 text-center">D</th>
                        <th className="px-3 py-2 text-right">Pts</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {group.standings.map((row) => {
                        const isQualified = qualifiedIds.has(row.playerId);
                        const isBestThird = bestThirdIds.has(row.playerId);
                        return (
                          <tr
                            key={row.playerId}
                            className={isQualified ? "bg-muted/35" : undefined}
                          >
                            <td className="px-3 py-2.5 text-ink-muted tabular-nums">
                              {row.rank}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2">
                                <Link
                                  href={`/t/${tournament.id}/joueur/${encodeURIComponent(
                                    playerMap.get(row.playerId)?.lichessUsername ??
                                      row.lichessUsernameDisplay.toLowerCase()
                                  )}`}
                                  className="font-medium text-ink hover:text-accent hover:underline"
                                >
                                  {row.displayName}
                                </Link>
                                {isBestThird ? (
                                  <span className="rounded border border-line-strong bg-page px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary">
                                    3e Q
                                  </span>
                                ) : isQualified && group.isComplete ? (
                                  <span className="rounded border border-accent/30 bg-page px-1.5 py-0.5 text-[10px] font-medium text-accent">
                                    Q
                                  </span>
                                ) : null}
                                {row.needsTiebreakDecision ? (
                                  <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                                    Égalité
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td className="px-2 py-2.5 text-center tabular-nums text-ink-secondary">
                              {row.played}
                            </td>
                            <td className="px-2 py-2.5 text-center tabular-nums text-ink-secondary">
                              {row.wins}
                            </td>
                            <td className="px-2 py-2.5 text-center tabular-nums text-ink-secondary">
                              {row.draws}
                            </td>
                            <td className="px-2 py-2.5 text-center tabular-nums text-ink-secondary">
                              {row.losses}
                            </td>
                            <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-ink">
                              {row.points}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>

          {bestThirds.length > 0 && plan && plan.bestExtraNeeded > 0 ? (
            <div className="overflow-hidden rounded-lg border border-line bg-surface">
              <div className="flex items-center justify-between border-b border-line bg-page px-4 py-2.5">
                <h3 className="text-sm font-semibold text-ink">
                  Classement des meilleurs troisièmes
                </h3>
                <span className="text-xs text-ink-muted tabular-nums">
                  {plan.bestExtraNeeded} qualifié(s)
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-line bg-page/50 text-xs font-medium text-ink-secondary">
                    <tr>
                      <th className="px-3 py-2 w-8">#</th>
                      <th className="px-3 py-2">Joueur</th>
                      <th className="px-3 py-2">Poule</th>
                      <th className="px-2 py-2 text-center">J</th>
                      <th className="px-2 py-2 text-center">V</th>
                      <th className="px-3 py-2 text-right">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {bestThirds.map((row, idx) => {
                      const qualified = idx < plan.bestExtraNeeded;
                      return (
                        <tr
                          key={row.playerId}
                          className={qualified ? "bg-muted/35" : undefined}
                        >
                          <td className="px-3 py-2 tabular-nums text-ink-muted">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 font-medium text-ink">
                            {row.displayName}{" "}
                            {qualified ? (
                              <span className="ml-1 rounded border border-line-strong bg-page px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary">
                                Q
                              </span>
                            ) : null}
                          </td>
                          <td className="px-3 py-2 text-ink-secondary">
                            {row.groupName ?? "—"}
                          </td>
                          <td className="px-2 py-2 text-center tabular-nums text-ink-secondary">
                            {row.played}
                          </td>
                          <td className="px-2 py-2 text-center tabular-nums text-ink-secondary">
                            {row.wins}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums text-ink">
                            {row.points}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </section>
      ) : (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">
              Joueurs inscrits
            </h2>
            <span className="text-xs text-ink-muted tabular-nums">
              {players.length} / {tournament.playerCount}
            </span>
          </div>

          {players.length === 0 ? (
            <div className="rounded-lg border border-line bg-surface p-6 text-sm text-ink-secondary">
              Aucun joueur inscrit pour le moment.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-line bg-surface">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line bg-page text-xs font-medium text-ink-secondary">
                  <tr>
                    <th className="px-4 py-2.5 w-14">#</th>
                    <th className="px-4 py-2.5">Joueur</th>
                    <th className="px-4 py-2.5">Compte Lichess</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {players.map((player, index) => (
                    <tr key={player.id}>
                      <td className="px-4 py-2.5 text-ink-muted tabular-nums">
                        {index + 1}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-ink">
                        {player.displayName}
                      </td>
                      <td className="px-4 py-2.5">
                        <a
                          href={`https://lichess.org/@/${encodeURIComponent(player.lichessUsernameDisplay)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-accent hover:underline"
                        >
                          {player.lichessUsernameDisplay}
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
