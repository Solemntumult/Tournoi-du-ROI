import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { isDatabaseConfigured } from "@/db";
import { PHASE_LABELS, getGameActionLabel } from "@/lib/bracket";
import { loadTournamentOverview } from "@/lib/tournament-data";
import { getExtraQualifierLabel } from "@/lib/tournament-rules";
import { AutoSync } from "@/components/AutoSync";
import { ForfeitNotifier } from "@/components/ForfeitNotifier";
import { LichessGameLink } from "@/components/LichessGameLink";
import { NoShowCountdown } from "@/components/NoShowCountdown";
import { TempoCountdown } from "@/components/TempoCountdown";
import { ArrowLeftIcon, CrownIcon } from "@/components/ChessIcons";
import {
  GameStatusBadge,
  TournamentStatusBadge,
} from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

function formatPlayerGameOutcome(
  result: "white" | "black" | "draw" | null,
  isWhite: boolean,
  isArmageddon: boolean,
  lichessStatus?: string | null
): { label: string; toneClass: string } {
  if (!result) return { label: "—", toneClass: "text-ink-muted" };
  if (result === "draw") {
    if (isArmageddon) {
      return isWhite
        ? { label: "Nulle (défaite Armageddon)", toneClass: "text-loss" }
        : { label: "Nulle (victoire Armageddon)", toneClass: "text-win" };
    }
    return { label: "Match nul", toneClass: "text-ink-secondary" };
  }
  const won = (result === "white" && isWhite) || (result === "black" && !isWhite);
  const suffix = lichessStatus === "forfeit" ? " (forfait)" : "";
  return won
    ? { label: `Victoire${suffix}`, toneClass: "text-win" }
    : { label: `Défaite${suffix}`, toneClass: "text-loss" };
}

export default async function PlayerPage({
  params,
}: {
  params: Promise<{ id: string; username: string }>;
}) {
  const { id, username } = await params;
  if (!uuidSchema.safeParse(id).success || !isDatabaseConfigured()) {
    notFound();
  }

  const overview = await loadTournamentOverview(id);
  if (!overview) {
    notFound();
  }

  const normalized = decodeURIComponent(username).trim().toLowerCase();
  const player = overview.players.find((p) => p.lichessUsername === normalized);
  if (!player) {
    notFound();
  }

  const {
    tournament,
    isPaused,
    playerMap,
    groups,
    groupMatches,
    knockoutMatches,
  } = overview;
  const playerGroup = groups.find((g) => g.id === player.groupId) ?? null;
  const standing =
    playerGroup?.standings.find((s) => s.playerId === player.id) ?? null;
  const isQualified = overview.qualifiedIds.has(player.id);
  const isBestThird = overview.bestThirdIds.has(player.id);

  const myGroupMatches = groupMatches
    .filter((m) => m.playerAId === player.id || m.playerBId === player.id)
    .sort((a, b) => a.round - b.round);

  const myKnockoutMatches = knockoutMatches.filter(
    (m) => m.playerAId === player.id || m.playerBId === player.id
  );

  // Prochaine partie active (phase finale prioritaire si en cours).
  const activeGames = [...myKnockoutMatches, ...myGroupMatches]
    .flatMap((m) => m.games.map((g) => ({ match: m, game: g })))
    .filter(
      ({ game }) =>
        (game.status === "creee" || game.status === "en_cours") &&
        Boolean(game.lichessUrl)
    );
  const nextGameEntry = activeGames[0] ?? null;

  const myWaitingGames = [...myKnockoutMatches, ...myGroupMatches].flatMap((m) =>
    m.games.filter((g) => g.status === "creee")
  );
  const hasWaitingGames = myWaitingGames.length > 0;
  const noShowDeadlinesIso = myWaitingGames
    .map((g) => g.noShow?.deadlineIso)
    .filter((iso): iso is string => Boolean(iso));

  const syncEnabled =
    tournament.status === "poules" || tournament.status === "phase_finale";

  return (
    <div className="space-y-8">
      <AutoSync
        tournamentId={tournament.id}
        enabled={syncEnabled}
        hasWaitingGames={hasWaitingGames}
        noShowDeadlinesIso={noShowDeadlinesIso}
        serverNowIso={overview.serverNowIso}
      />

      <section className="space-y-4 border-b border-line pb-6 animate-reveal">
        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
          <Link
            href={
              tournament.status === "termine"
                ? `/t/${tournament.id}?details=1`
                : `/t/${tournament.id}`
            }
            className="inline-flex items-center gap-1.5 hover:text-gold transition-colors"
          >
            <ArrowLeftIcon className="h-3.5 w-3.5" />
            <span>{tournament.name}</span>
          </Link>
          <TournamentStatusBadge
            status={tournament.status}
            paused={isPaused}
            compact
          />
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-5xl">
              {player.displayName}
            </h1>
            <p className="text-sm text-ink-secondary">
              Compte Lichess :{" "}
              <a
                href={`https://lichess.org/@/${encodeURIComponent(player.lichessUsernameDisplay)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-gold hover:underline"
              >
                @{player.lichessUsernameDisplay}
              </a>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {playerGroup ? (
              <span className="rounded-full border border-line bg-surface px-3 py-1 font-medium text-ink-secondary">
                Poule {playerGroup.name}
              </span>
            ) : null}
            {isBestThird ? (
              <span className="rounded-full border border-gold-border bg-gold-soft px-3 py-1 font-medium text-gold">
                Qualifié (meilleur{" "}
                {getExtraQualifierLabel(tournament.qualifiersPerGroup, "short")})
              </span>
            ) : isQualified && playerGroup?.isComplete ? (
              <span className="rounded-full border border-win-border bg-win-soft px-3 py-1 font-medium text-win">
                Qualifié
              </span>
            ) : null}
          </div>
        </div>
      </section>

      {tournament.status === "termine" ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold-border bg-gold-soft px-4 py-3 text-sm animate-reveal">
          <span className="inline-flex items-center gap-2 font-medium text-ink">
            <CrownIcon className="h-4 w-4 text-gold" />
            <span>Ce tournoi est terminé.</span>
          </span>
          <Link
            href={`/t/${tournament.id}`}
            className="tdr-btn-primary px-3.5 py-1.5 text-xs"
          >
            Voir la page de victoire
          </Link>
        </div>
      ) : null}

      <ForfeitNotifier
        tournamentId={tournament.id}
        forfeitedGames={overview.forfeitedGames}
        currentPlayerId={player.id}
        hasWaitingGames={hasWaitingGames}
        showWaitingTip={syncEnabled && !isPaused}
      />

      {isPaused && tournament.status !== "termine" ? (
        <p className="rounded-lg border border-gold-border bg-gold-soft px-4 py-3 text-sm text-ink animate-reveal">
          <strong className="text-gold">Tournoi en pause</strong> — les
          nouveaux matchs sont temporairement suspendus jusqu&apos;à la reprise
          décidée par l&apos;organisateur.
        </p>
      ) : null}

      {!isPaused && tournament.status !== "termine" && overview.tempo ? (
        <p className="rounded-lg border border-gold-border bg-gold-soft px-4 py-3 text-sm text-ink animate-reveal">
          <strong className="text-gold">Temps de repos</strong> —{" "}
          <TempoCountdown
            tournamentId={tournament.id}
            resumeAtIso={overview.tempo.resumeAtIso}
            serverNowIso={overview.tempo.serverNowIso}
            message={overview.tempo.message}
          />
        </p>
      ) : null}

      {/* Prochaine partie mise en avant */}
      {nextGameEntry ? (
        <section className="tdr-card border-gold-border bg-gradient-to-r from-card to-gold-soft/30 p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between animate-reveal-delay-1">
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
              Prochaine partie
            </p>
            <p className="font-display text-2xl font-semibold text-ink">
              {nextGameEntry.match.phase === "poule"
                ? `Phase des poules — Match n°${nextGameEntry.match.round}`
                : `${PHASE_LABELS[nextGameEntry.match.phase] ?? nextGameEntry.match.phase} — ${
                    nextGameEntry.game.isArmageddon
                      ? "Armageddon"
                      : `Partie ${nextGameEntry.game.gameNumber}`
                  }`}
            </p>
            {(() => {
              const isWhite = nextGameEntry.game.whitePlayerId === player.id;
              const oppId = isWhite
                ? nextGameEntry.game.blackPlayerId
                : nextGameEntry.game.whitePlayerId;
              const opp = playerMap.get(oppId);
              const absentOpponent =
                !isPaused &&
                nextGameEntry.game.status === "creee" &&
                nextGameEntry.game.noShow &&
                ((isWhite && nextGameEntry.game.noShow.absentSide === "black") ||
                  (!isWhite && nextGameEntry.game.noShow.absentSide === "white"));

              return (
                <div className="space-y-1">
                  <p className="text-sm text-ink-secondary">
                    Adversaire :{" "}
                    <strong className="text-ink">
                      {opp?.displayName ?? "?"}
                    </strong>{" "}
                    · Couleur :{" "}
                    <strong className="text-ink">
                      {isWhite ? "Blancs" : "Noirs"}
                    </strong>
                  </p>
                  {absentOpponent && nextGameEntry.game.noShow ? (
                    <p className="text-xs font-medium text-gold tabular-nums">
                      Adversaire hors ligne sur Lichess — victoire par forfait{" "}
                      <NoShowCountdown
                        deadlineIso={nextGameEntry.game.noShow.deadlineIso}
                        serverNowIso={overview.serverNowIso}
                      />
                      .
                    </p>
                  ) : null}
                </div>
              );
            })()}
          </div>
          {nextGameEntry.game.status === "creee" && isPaused ? (
            <span className="inline-flex w-fit items-center rounded-md border border-gold-border bg-gold-soft px-4 py-2 text-xs font-medium text-gold">
              En pause
            </span>
          ) : nextGameEntry.game.lichessUrl ? (
            <LichessGameLink
              tournamentId={tournament.id}
              gameId={nextGameEntry.game.id}
              href={nextGameEntry.game.lichessUrl}
              label={getGameActionLabel(
                nextGameEntry.match.phase,
                nextGameEntry.game.status,
                nextGameEntry.game.isArmageddon
              )}
              className="tdr-btn-primary w-fit px-5 py-2.5 text-sm"
              iconClassName="h-4 w-4"
            />
          ) : null}
        </section>
      ) : null}

      {/* Statistiques poule */}
      {standing ? (
        <section className="grid gap-3 grid-cols-2 sm:grid-cols-5 animate-reveal-delay-1">
          <div className="tdr-card px-4 py-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
              Rang poule
            </p>
            <p className="mt-1 text-xl font-semibold text-gold tabular-nums">
              {standing.rank}e
            </p>
          </div>
          <div className="tdr-card px-4 py-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
              Points
            </p>
            <p className="mt-1 text-xl font-semibold text-ink tabular-nums">
              {standing.points}
            </p>
          </div>
          <div className="tdr-card px-4 py-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
              Victoires
            </p>
            <p className="mt-1 text-xl font-semibold text-win tabular-nums">
              {standing.wins}
            </p>
          </div>
          <div className="tdr-card px-4 py-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
              Nulles
            </p>
            <p className="mt-1 text-xl font-semibold text-ink-secondary tabular-nums">
              {standing.draws}
            </p>
          </div>
          <div className="tdr-card px-4 py-3.5 col-span-2 sm:col-span-1">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
              Défaites
            </p>
            <p className="mt-1 text-xl font-semibold text-loss tabular-nums">
              {standing.losses}
            </p>
          </div>
        </section>
      ) : null}

      {/* Matchs de phase finale */}
      {myKnockoutMatches.length > 0 ? (
        <section className="space-y-4 animate-reveal-delay-2">
          <h2 className="font-display text-2xl font-semibold text-ink">
            Matchs de phase finale
          </h2>
          <div className="space-y-3">
            {myKnockoutMatches.map((match) => {
              const oppId =
                match.playerAId === player.id ? match.playerBId : match.playerAId;
              const opp = oppId ? playerMap.get(oppId) : null;
              return (
                <div key={match.id} className="tdr-card overflow-hidden">
                  <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-3 text-xs">
                    <span className="font-semibold text-ink">
                      {PHASE_LABELS[match.phase] ?? match.phase} vs{" "}
                      {opp?.displayName ?? "À déterminer"}
                    </span>
                    <span className="tabular-nums text-ink-secondary">
                      {match.series
                        ? `Série : ${match.series.scoreA} – ${match.series.scoreB}`
                        : "En attente"}
                    </span>
                  </div>
                  {match.games.length === 0 ? (
                    <p className="px-4 py-3 text-xs text-ink-muted">
                      Aucune partie créée pour le moment.
                    </p>
                  ) : (
                    <ul className="divide-y divide-line/80 text-xs">
                      {match.games.map((g) => {
                        const isWhite = g.whitePlayerId === player.id;
                        const outcome = formatPlayerGameOutcome(
                          g.result,
                          isWhite,
                          g.isArmageddon,
                          g.lichessStatus
                        );
                        return (
                          <li
                            key={g.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="font-medium text-ink">
                                {g.isArmageddon
                                  ? "Armageddon"
                                  : `Partie ${g.gameNumber}`}
                              </span>
                              <span className="text-ink-muted">
                                · {isWhite ? "Blancs" : "Noirs"}
                              </span>
                              <GameStatusBadge status={g.status} />
                            </div>
                            {g.status === "terminee" ? (
                              <span className={`font-semibold ${outcome.toneClass}`}>
                                {outcome.label}
                              </span>
                            ) : g.status === "creee" && isPaused ? (
                              <span className="font-medium text-gold">
                                En pause
                              </span>
                            ) : g.lichessUrl &&
                              (g.status === "creee" || g.status === "en_cours") ? (
                              <LichessGameLink
                                tournamentId={tournament.id}
                                gameId={g.id}
                                href={g.lichessUrl}
                                label={getGameActionLabel(
                                  match.phase,
                                  g.status,
                                  g.isArmageddon
                                )}
                                className="inline-flex items-center gap-1 font-medium text-gold hover:underline"
                                iconClassName="h-3 w-3"
                              />
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Matchs de poule */}
      <section className="space-y-4 animate-reveal-delay-2">
        <h2 className="font-display text-2xl font-semibold text-ink">
          Matchs de poule
        </h2>
        {myGroupMatches.length === 0 ? (
          <div className="tdr-card p-6 text-sm text-ink-secondary">
            Aucun match de poule programmé pour le moment.
          </div>
        ) : (
          <div className="tdr-card overflow-hidden">
            <div className="overflow-x-auto tdr-scroll">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-line bg-surface text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Match</th>
                    <th className="px-4 py-3">Adversaire</th>
                    <th className="px-4 py-3">Couleur</th>
                    <th className="px-4 py-3 text-right">Statut / Résultat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/80">
                  {myGroupMatches.map((match) => {
                    const game = match.games[0];
                    const isWhite = game
                      ? game.whitePlayerId === player.id
                      : match.playerAId === player.id;
                    const oppId = isWhite
                      ? (game?.blackPlayerId ?? match.playerBId)
                      : (game?.whitePlayerId ?? match.playerAId);
                    const opp = oppId ? playerMap.get(oppId) : null;
                    const outcome = formatPlayerGameOutcome(
                      game?.result ?? null,
                      isWhite,
                      false,
                      game?.lichessStatus
                    );

                    return (
                      <tr
                        key={match.id}
                        className="hover:bg-card-hover/50 transition-colors"
                      >
                        <td className="px-4 py-3 tabular-nums text-ink-secondary">
                          Match n°{match.round}
                        </td>
                        <td className="px-4 py-3 font-medium text-ink">
                          {opp ? (
                            <Link
                              href={`/t/${tournament.id}/joueur/${encodeURIComponent(opp.lichessUsername)}`}
                              className="hover:text-gold hover:underline"
                            >
                              {opp.displayName}
                            </Link>
                          ) : (
                            "?"
                          )}
                        </td>
                        <td className="px-4 py-3 text-ink-secondary">
                          <span className="inline-flex items-center gap-2">
                            <span
                              aria-hidden="true"
                              className={`h-2.5 w-2.5 rounded-[2px] border ${
                                isWhite
                                  ? "border-line-strong bg-white"
                                  : "border-ink bg-[#1c2432]"
                              }`}
                            />
                            {isWhite ? "Blancs" : "Noirs"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {game?.status === "terminee" ? (
                            <span className={`font-semibold ${outcome.toneClass}`}>
                              {outcome.label}
                            </span>
                          ) : game?.status === "creee" && isPaused ? (
                            <span className="font-medium text-gold">
                              En pause
                            </span>
                          ) : game?.lichessUrl &&
                            (game.status === "creee" ||
                              game.status === "en_cours") ? (
                            <LichessGameLink
                              tournamentId={tournament.id}
                              gameId={game.id}
                              href={game.lichessUrl}
                              label={getGameActionLabel(match.phase, game.status)}
                              className="inline-flex items-center gap-1 font-medium text-gold hover:underline"
                              iconClassName="h-3 w-3"
                            />
                          ) : (
                            <GameStatusBadge status={game?.status ?? "a_creer"} />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
