import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { isDatabaseConfigured } from "@/db";
import { PHASE_LABELS } from "@/lib/bracket";
import { loadTournamentOverview } from "@/lib/tournament-data";
import {
  computeBracketPlan,
  formatBracketSummary,
  formatClock,
  getExtraQualifierLabel,
  getGroupBalanceWarning,
  isScheduledInFuture,
} from "@/lib/tournament-rules";
import { AutoSync } from "@/components/AutoSync";
import { ChampionCelebration } from "@/components/ChampionCelebration";
import { CalendarIcon, CrownIcon } from "@/components/ChessIcons";
import { ForfeitNotifier } from "@/components/ForfeitNotifier";
import { KnockoutBracket } from "@/components/KnockoutBracket";
import { LocalDateTime } from "@/components/LocalDateTime";
import { RulesAccordion } from "@/components/RulesAccordion";
import { TempoCountdown } from "@/components/TempoCountdown";
import { TournamentStatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

function formatSeriesScore(score: number): string {
  return Number.isInteger(score)
    ? String(score)
    : score.toFixed(1).replace(".", ",");
}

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
    isPaused,
    players,
    playerMap,
    groups,
    groupMatches,
    knockoutMatches,
    bestThirds,
    qualifiedIds,
    bestThirdIds,
    eliminatedPlayers,
  } = overview;

  const finalMatch = knockoutMatches.find((m) => m.phase === "finale") ?? null;
  const champion =
    tournament.status === "termine" && finalMatch?.winnerId
      ? playerMap.get(finalMatch.winnerId) ?? null
      : null;

  // Finaliste et score de la finale pour la page de victoire et la vue détaillée.
  const finalist =
    champion && finalMatch
      ? (() => {
          const oppId =
            finalMatch.playerAId === champion.id
              ? finalMatch.playerBId
              : finalMatch.playerAId;
          return oppId ? playerMap.get(oppId) ?? null : null;
        })()
      : null;

  const finalScoreLabel =
    champion && finalMatch?.series
      ? (() => {
          const champScore =
            finalMatch.playerAId === champion.id
              ? finalMatch.series.scoreA
              : finalMatch.series.scoreB;
          const oppScore =
            finalMatch.playerAId === champion.id
              ? finalMatch.series.scoreB
              : finalMatch.series.scoreA;
          return `${formatSeriesScore(champScore)} – ${formatSeriesScore(oppScore)}${
            finalMatch.series.decidedByArmageddon ? " (Armageddon)" : ""
          }`;
        })()
      : null;

  if (champion && !showDetails) {
    return (
      <ChampionCelebration
        tournamentId={tournament.id}
        tournamentName={tournament.name}
        winnerName={champion.displayName}
        winnerLichessUsername={champion.lichessUsernameDisplay}
        finalistName={finalist?.displayName ?? null}
        finalScoreLabel={finalScoreLabel}
        playerCount={players.length}
      />
    );
  }

  const isOpen = tournament.status === "inscriptions";
  const isFinished = tournament.status === "termine";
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

  // Statistiques réelles calculées à partir des matchs existants.
  const allMatches = [...groupMatches, ...knockoutMatches];
  const waitingGames = allMatches.flatMap((m) =>
    m.games.filter((g) => g.status === "creee")
  );
  const hasWaitingGames = waitingGames.length > 0;
  const noShowDeadlinesIso = waitingGames
    .map((g) => g.noShow?.deadlineIso)
    .filter((iso): iso is string => Boolean(iso));

  const finishedMatchesCount = allMatches.filter(
    (m) => m.status === "termine"
  ).length;
  const remainingMatchesCount = allMatches.filter(
    (m) => m.status !== "termine" && m.status !== "annule"
  ).length;
  const totalQualifiers = plan?.targetBracketSize ?? tournament.groupCount * tournament.qualifiersPerGroup;

  const progressPercent =
    allMatches.length > 0
      ? Math.round((finishedMatchesCount / allMatches.length) * 100)
      : tournament.playerCount > 0
        ? Math.round((players.length / tournament.playerCount) * 100)
        : 0;

  // Parcours réel du champion en phase finale.
  const championPath = champion
    ? knockoutMatches
        .filter(
          (m) =>
            m.status === "termine" &&
            (m.playerAId === champion.id || m.playerBId === champion.id)
        )
        .map((m) => {
          const oppId =
            m.playerAId === champion.id ? m.playerBId : m.playerAId;
          const opp = oppId ? playerMap.get(oppId) : null;
          const champScore = m.series
            ? m.playerAId === champion.id
              ? m.series.scoreA
              : m.series.scoreB
            : null;
          const oppScore = m.series
            ? m.playerAId === champion.id
              ? m.series.scoreB
              : m.series.scoreA
            : null;
          return {
            id: m.id,
            phaseLabel: PHASE_LABELS[m.phase] ?? m.phase,
            opponentName: opp?.displayName ?? "—",
            score:
              champScore !== null && oppScore !== null
                ? `${formatSeriesScore(champScore)} – ${formatSeriesScore(oppScore)}`
                : "—",
            armageddon: Boolean(m.series?.decidedByArmageddon),
          };
        })
    : [];

  return (
    <div className="space-y-8">
      <AutoSync
        tournamentId={tournament.id}
        enabled={syncEnabled}
        hasWaitingGames={hasWaitingGames}
        noShowDeadlinesIso={noShowDeadlinesIso}
        serverNowIso={overview.serverNowIso}
      />
      <ForfeitNotifier
        tournamentId={tournament.id}
        forfeitedGames={overview.forfeitedGames}
        hasWaitingGames={hasWaitingGames}
      />

      {/* En-tête du tournoi */}
      <section className="space-y-5 border-b border-line pb-7 animate-reveal">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <TournamentStatusBadge status={tournament.status} paused={isPaused} />
              <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                <CalendarIcon className="h-3.5 w-3.5" />
                <LocalDateTime
                  iso={(tournament.startsAt ?? tournament.createdAt).toISOString()}
                />
              </span>
            </div>

            <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-5xl">
              {tournament.name}
            </h1>

            <p className="text-sm text-ink-secondary tabular-nums">
              {players.length} / {tournament.playerCount} participants
              {isFinished
                ? " · Compétition terminée"
                : allMatches.length > 0
                  ? ` · ${finishedMatchesCount} / ${allMatches.length} matchs terminés (${progressPercent}%)`
                  : " · En attente du démarrage"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {champion ? (
              <Link
                href={`/t/${tournament.id}`}
                className="tdr-btn-secondary border-gold-border bg-gold-soft px-3.5 py-2 text-sm text-gold hover:bg-gold/20"
              >
                <CrownIcon className="h-4 w-4" />
                <span>Le Roi du Mois</span>
              </Link>
            ) : null}

            {isOpen && !isFull ? (
              <Link
                href={`/t/${tournament.id}/inscription`}
                className="tdr-btn-primary px-4 py-2 text-sm"
              >
                S&apos;inscrire au tournoi
              </Link>
            ) : null}

            {groups.length > 0 ? (
              <nav
                aria-label="Navigation du tournoi"
                className="inline-flex rounded-lg border border-line bg-surface p-1 text-sm"
              >
                <span className="rounded-md bg-card px-3 py-1.5 font-medium text-gold border border-gold-border/60">
                  Vue d&apos;ensemble
                </span>
                <Link
                  href={`/t/${tournament.id}/matchs`}
                  className="rounded-md px-3 py-1.5 text-ink-secondary hover:text-ink transition-colors"
                >
                  Matchs
                </Link>
              </nav>
            ) : null}
          </div>
        </div>

        {/* Barre de progression générale */}
        {!isFinished && (allMatches.length > 0 || tournament.playerCount > 0) ? (
          <div className="space-y-1.5">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  allMatches.length > 0 ? "bg-win" : "bg-gold"
                }`}
                style={{ width: `${Math.min(100, progressPercent)}%` }}
              />
            </div>
          </div>
        ) : null}
      </section>

      {/* Mise en valeur du champion quand le tournoi est terminé */}
      {champion ? (
        <section className="relative overflow-hidden rounded-2xl border border-gold-border bg-gradient-to-br from-card via-card to-gold-soft/40 p-6 sm:p-8 chess-grid-subtle animate-reveal">
          <div className="relative space-y-6">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-4">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-gold-border bg-gold-soft text-gold">
                  <CrownIcon className="h-7 w-7" />
                </span>
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">
                    Le Roi du Tournoi
                  </p>
                  <h2 className="font-display text-3xl font-semibold text-ink sm:text-4xl">
                    {champion.displayName}
                  </h2>
                  <p className="text-sm text-ink-secondary">
                    <a
                      href={`https://lichess.org/@/${encodeURIComponent(champion.lichessUsernameDisplay)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-gold hover:underline"
                    >
                      @{champion.lichessUsernameDisplay}
                    </a>
                  </p>
                </div>
              </div>

              {finalist ? (
                <div className="rounded-xl border border-line bg-card/90 px-5 py-3.5 text-sm space-y-1 shadow-sm sm:text-right">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                    Finale
                  </p>
                  <p className="font-semibold text-ink tabular-nums">
                    {finalScoreLabel ?? "Terminée"}
                  </p>
                  <p className="text-xs text-ink-secondary">
                    Finaliste :{" "}
                    <Link
                      href={`/t/${tournament.id}/joueur/${encodeURIComponent(finalist.lichessUsername)}`}
                      className="text-ink hover:text-gold hover:underline"
                    >
                      {finalist.displayName}
                    </Link>
                  </p>
                </div>
              ) : null}
            </div>

            {championPath.length > 0 ? (
              <div className="border-t border-line/80 pt-5 space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-muted">
                  Parcours du champion
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {championPath.map((step) => (
                    <div
                      key={step.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-line bg-card/85 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-ink truncate">
                          {step.phaseLabel}
                        </p>
                        <p className="text-ink-muted truncate">
                          vs {step.opponentName}
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold text-win tabular-nums">
                        {step.score}
                        {step.armageddon ? "*" : ""}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Bandeau de résumé statistique compact (données réelles uniquement) */}
      <section className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 animate-reveal-delay-1">
        <div className="tdr-card px-4 py-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
            Participants
          </p>
          <p className="mt-1 text-xl font-semibold text-ink tabular-nums">
            {players.length}
            <span className="text-sm font-normal text-ink-muted">
              /{tournament.playerCount}
            </span>
          </p>
        </div>

        <div className="tdr-card px-4 py-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
            Poules
          </p>
          <p className="mt-1 text-xl font-semibold text-ink tabular-nums">
            {tournament.groupCount}
          </p>
        </div>

        <div className="tdr-card px-4 py-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
            Qualifiés
          </p>
          <p className="mt-1 text-xl font-semibold text-gold tabular-nums">
            {totalQualifiers}
          </p>
        </div>

        <div className="tdr-card px-4 py-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
            Matchs terminés
          </p>
          <p className="mt-1 text-xl font-semibold text-win tabular-nums">
            {allMatches.length > 0 ? finishedMatchesCount : "—"}
          </p>
        </div>

        <div className="tdr-card px-4 py-3.5 col-span-2 sm:col-span-1">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
            {isFinished ? "Statut" : "Matchs restants"}
          </p>
          <p className="mt-1 text-xl font-semibold text-ink tabular-nums">
            {isFinished
              ? "Clos"
              : allMatches.length > 0
                ? remainingMatchesCount
                : "—"}
          </p>
        </div>
      </section>

      {/* Bandeau de pause */}
      {isPaused && !isFinished ? (
        <p className="rounded-lg border border-gold-border bg-gold-soft px-4 py-3 text-sm text-ink">
          <strong className="text-gold">Tournoi en pause</strong> —
          l&apos;organisateur a suspendu temporairement le lancement des
          prochains matchs. Les parties déjà commencées peuvent se terminer ; la
          suite reprendra dès la levée de la pause.
        </p>
      ) : null}

      {!isPaused && !isFinished && overview.tempo ? (
        <p className="rounded-lg border border-gold-border bg-gold-soft px-4 py-3 text-sm text-ink">
          <strong className="text-gold">Temps de repos</strong> —{" "}
          <TempoCountdown
            tournamentId={tournament.id}
            resumeAtIso={overview.tempo.resumeAtIso}
            serverNowIso={overview.tempo.serverNowIso}
            message={overview.tempo.message}
          />
        </p>
      ) : null}

      {/* Bloc d'attente si tournoi complet et planifié dans le futur */}
      {isOpen && isFull && isScheduledFuture && startsAtIso ? (
        <p className="rounded-lg border border-gold-border bg-gold-soft px-4 py-3 text-sm text-ink">
          Inscriptions complètes ({tournament.playerCount} /{" "}
          {tournament.playerCount}). Le tirage des poules et les matchs
          démarreront automatiquement le{" "}
          <strong className="text-gold">
            <LocalDateTime iso={startsAtIso} />
          </strong>
          .
        </p>
      ) : null}

      {/* Arbre des phases finales */}
      {knockoutMatches.length > 0 ? (
        <KnockoutBracket
          tournamentId={tournament.id}
          matches={knockoutMatches}
          playerMap={playerMap}
          eliminatedPlayers={eliminatedPlayers}
        />
      ) : null}

      {/* Poules & Classements */}
      {groups.length > 0 ? (
        <section className="space-y-5 animate-reveal-delay-2">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="space-y-1">
              <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
                Poules &amp; Classements
              </h2>
              <p className="text-xs text-ink-muted">
                J : joués · V : victoires · N : nulles · D : défaites · Pts :
                points (3 / 1 / 0)
              </p>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {groups.map((group) => (
              <div key={group.id} className="tdr-card overflow-hidden">
                <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-3">
                  <h3 className="font-display text-xl font-semibold text-ink">
                    Poule {group.name}
                  </h3>
                  <span className="text-xs text-ink-muted tabular-nums">
                    {group.players.length} joueurs
                  </span>
                </div>

                <div className="overflow-x-auto tdr-scroll">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="border-b border-line bg-muted/60 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      <tr>
                        <th className="px-3 py-2.5 w-10 text-center">#</th>
                        <th className="px-3 py-2.5">Joueur</th>
                        <th className="px-2 py-2.5 text-center">J</th>
                        <th className="px-2 py-2.5 text-center">V</th>
                        <th className="px-2 py-2.5 text-center">N</th>
                        <th className="px-2 py-2.5 text-center">D</th>
                        <th className="px-3.5 py-2.5 text-right">Pts</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/80">
                      {group.standings.map((row) => {
                        const isQualified = qualifiedIds.has(row.playerId);
                        const isBestThird = bestThirdIds.has(row.playerId);
                        const username =
                          playerMap.get(row.playerId)?.lichessUsername ??
                          row.lichessUsernameDisplay.toLowerCase();

                        return (
                          <tr
                            key={row.playerId}
                            className={`transition-colors hover:bg-card-hover/60 ${
                              isQualified ? "bg-win-soft/45" : ""
                            }`}
                          >
                            <td className="px-3 py-3 text-center tabular-nums">
                              <span
                                className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                                  row.rank === 1 && group.isComplete
                                    ? "bg-gold-soft text-gold border border-gold-border"
                                    : isQualified
                                      ? "bg-win-soft text-win border border-win-border"
                                      : "text-ink-muted"
                                }`}
                              >
                                {row.rank}
                              </span>
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex flex-wrap items-center gap-2">
                                <Link
                                  href={`/t/${tournament.id}/joueur/${encodeURIComponent(username)}`}
                                  className="font-medium text-ink hover:text-gold hover:underline"
                                >
                                  {row.displayName}
                                </Link>
                                {isBestThird ? (
                                  <span className="rounded border border-gold-border bg-gold-soft px-1.5 py-0.5 text-[10px] font-semibold text-gold">
                                    {getExtraQualifierLabel(
                                      tournament.qualifiersPerGroup,
                                      "short"
                                    )}{" "}
                                    Q
                                  </span>
                                ) : isQualified && group.isComplete ? (
                                  <span className="rounded border border-win-border bg-win-soft px-1.5 py-0.5 text-[10px] font-semibold text-win">
                                    Q
                                  </span>
                                ) : null}
                                {row.needsTiebreakDecision ? (
                                  <span className="rounded border border-gold-border bg-gold-soft px-1.5 py-0.5 text-[10px] font-medium text-gold">
                                    Égalité
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td className="px-2 py-3 text-center tabular-nums text-ink-secondary">
                              {row.played}
                            </td>
                            <td className="px-2 py-3 text-center tabular-nums text-win">
                              {row.wins}
                            </td>
                            <td className="px-2 py-3 text-center tabular-nums text-ink-secondary">
                              {row.draws}
                            </td>
                            <td className="px-2 py-3 text-center tabular-nums text-loss/90">
                              {row.losses}
                            </td>
                            <td className="px-3.5 py-3 text-right font-semibold tabular-nums text-ink">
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
            <div className="tdr-card overflow-hidden">
              <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-3">
                <h3 className="font-display text-xl font-semibold text-ink">
                  Meilleurs{" "}
                  {getExtraQualifierLabel(
                    tournament.qualifiersPerGroup,
                    "plural"
                  )}
                </h3>
                <span className="text-xs text-gold tabular-nums">
                  {plan.bestExtraNeeded} qualifié(s)
                </span>
              </div>
              <div className="overflow-x-auto tdr-scroll">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-line bg-muted/60 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="px-3 py-2.5 w-10 text-center">#</th>
                      <th className="px-3 py-2.5">Joueur</th>
                      <th className="px-3 py-2.5">Poule</th>
                      <th className="px-2 py-2.5 text-center">J</th>
                      <th className="px-2 py-2.5 text-center">V</th>
                      <th className="px-3.5 py-2.5 text-right">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/80">
                    {bestThirds.map((row, idx) => {
                      const qualified = idx < plan.bestExtraNeeded;
                      return (
                        <tr
                          key={row.playerId}
                          className={qualified ? "bg-gold-soft/45" : undefined}
                        >
                          <td className="px-3 py-2.5 text-center tabular-nums text-ink-muted">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 font-medium text-ink">
                            {row.displayName}{" "}
                            {qualified ? (
                              <span className="ml-1.5 rounded border border-gold-border bg-gold-soft px-1.5 py-0.5 text-[10px] font-semibold text-gold">
                                Q
                              </span>
                            ) : null}
                          </td>
                          <td className="px-3 py-2.5 text-ink-secondary">
                            {row.groupName ?? "—"}
                          </td>
                          <td className="px-2 py-2.5 text-center tabular-nums text-ink-secondary">
                            {row.played}
                          </td>
                          <td className="px-2 py-2.5 text-center tabular-nums text-win">
                            {row.wins}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-semibold tabular-nums text-ink">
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
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-semibold text-ink">
              Joueurs inscrits
            </h2>
            <span className="text-xs text-ink-muted tabular-nums">
              {players.length} / {tournament.playerCount}
            </span>
          </div>

          {players.length === 0 ? (
            <div className="tdr-card p-8 text-center text-sm text-ink-secondary">
              Aucun joueur inscrit pour le moment.
            </div>
          ) : (
            <div className="tdr-card overflow-hidden">
              <div className="overflow-x-auto tdr-scroll">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line bg-surface text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="px-4 py-3 w-14">#</th>
                      <th className="px-4 py-3">Joueur</th>
                      <th className="px-4 py-3">Compte Lichess</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/80">
                    {players.map((player, index) => (
                      <tr
                        key={player.id}
                        className="hover:bg-card-hover/50 transition-colors"
                      >
                        <td className="px-4 py-3 text-ink-muted tabular-nums">
                          {index + 1}
                        </td>
                        <td className="px-4 py-3 font-medium text-ink">
                          {player.displayName}
                        </td>
                        <td className="px-4 py-3">
                          <a
                            href={`https://lichess.org/@/${encodeURIComponent(player.lichessUsernameDisplay)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-gold hover:underline"
                          >
                            @{player.lichessUsernameDisplay}
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Bloc des règles (repliable) */}
      <RulesAccordion
        clockLabel={formatClock(
          tournament.clockLimitSeconds,
          tournament.clockIncrementSeconds
        )}
        armageddonLabel={formatClock(
          tournament.armageddonLimitSeconds,
          tournament.armageddonIncrementSeconds
        )}
        rated={tournament.rated}
        roundWindowHours={tournament.roundWindowHours}
        bracketSummary={bracketSummary}
        groupBalanceWarning={warning}
      />
    </div>
  );
}
