import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { isDatabaseConfigured } from "@/db";
import { PHASE_LABELS, getGameActionLabel } from "@/lib/bracket";
import { loadTournamentOverview } from "@/lib/tournament-data";
import { AutoSync } from "@/components/AutoSync";
import { ForfeitNotifier } from "@/components/ForfeitNotifier";
import { LichessGameLink } from "@/components/LichessGameLink";
import { NoShowCountdown } from "@/components/NoShowCountdown";
import { TempoCountdown } from "@/components/TempoCountdown";
import { CrownIcon } from "@/components/ChessIcons";
import {
  GameStatusBadge,
  TournamentStatusBadge,
} from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

function formatGroupResultScore(
  result: "white" | "black" | "draw" | null
): { white: string; black: string; label: string } {
  if (result === "white") {
    return { white: "1", black: "0", label: "Victoire Blancs · 3 – 0 pts" };
  }
  if (result === "black") {
    return { white: "0", black: "1", label: "Victoire Noirs · 0 – 3 pts" };
  }
  if (result === "draw") {
    return { white: "½", black: "½", label: "Match nul · 1 – 1 pt" };
  }
  return { white: "—", black: "—", label: "" };
}

function formatKnockoutResult(
  result: "white" | "black" | "draw" | null,
  isArmageddon: boolean
): string {
  if (result === "white") return "1 – 0";
  if (result === "black") return "0 – 1";
  if (result === "draw") {
    return isArmageddon ? "½ – ½ (Noirs vainqueurs)" : "½ – ½";
  }
  return "—";
}

function formatSeriesScore(score: number): string {
  return Number.isInteger(score)
    ? String(score)
    : score.toFixed(1).replace(".", ",");
}

export default async function TournamentMatchesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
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
    playerMap,
    groups,
    groupMatches,
    knockoutMatches,
  } = overview;
  const groupNameById = new Map(groups.map((g) => [g.id, g.name]));
  const syncEnabled =
    tournament.status === "poules" || tournament.status === "phase_finale";

  const waitingGames = [...groupMatches, ...knockoutMatches].flatMap((m) =>
    m.games.filter((g) => g.status === "creee")
  );
  const hasWaitingGames = waitingGames.length > 0;
  const noShowDeadlinesIso = waitingGames
    .map((g) => g.noShow?.deadlineIso)
    .filter((iso): iso is string => Boolean(iso));

  // Séries triées : série en cours en premier.
  const roundNumbers = Array.from(
    new Set(groupMatches.map((m) => m.round))
  ).sort((a, b) => {
    if (a === tournament.currentGroupRound) return -1;
    if (b === tournament.currentGroupRound) return 1;
    return a - b;
  });

  return (
    <div className="space-y-8">
      <AutoSync
        tournamentId={tournament.id}
        enabled={syncEnabled}
        hasWaitingGames={hasWaitingGames}
        noShowDeadlinesIso={noShowDeadlinesIso}
        serverNowIso={overview.serverNowIso}
      />

      {/* En-tête */}
      <section className="flex flex-col gap-5 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between animate-reveal">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <TournamentStatusBadge status={tournament.status} paused={isPaused} />
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Matchs — {tournament.name}
          </h1>
          <p className="text-sm text-ink-secondary">
            Liens officiels Lichess, statuts et résultats synchronisés
            automatiquement.
          </p>
        </div>

        <nav
          aria-label="Navigation du tournoi"
          className="flex flex-wrap items-center gap-2 text-sm"
        >
          {tournament.status === "termine" ? (
            <Link
              href={`/t/${tournament.id}`}
              className="tdr-btn-secondary border-gold-border bg-gold-soft px-3.5 py-2 text-gold hover:bg-gold/20"
            >
              <CrownIcon className="h-4 w-4" />
              <span>Le Roi du Mois</span>
            </Link>
          ) : null}

          <div className="inline-flex rounded-lg border border-line bg-surface p-1">
            <Link
              href={
                tournament.status === "termine"
                  ? `/t/${tournament.id}?details=1`
                  : `/t/${tournament.id}`
              }
              className="rounded-md px-3 py-1.5 text-ink-secondary hover:text-ink transition-colors"
            >
              Vue d&apos;ensemble
            </Link>
            <span className="rounded-md bg-card px-3 py-1.5 font-medium text-gold border border-gold-border/60">
              Matchs
            </span>
          </div>
        </nav>
      </section>

      {isPaused && tournament.status !== "termine" ? (
        <p className="rounded-lg border border-gold-border bg-gold-soft px-4 py-3 text-sm text-ink animate-reveal">
          <strong className="text-gold">Tournoi en pause</strong> — les
          nouveaux défis sont temporairement suspendus. Les parties déjà en
          cours peuvent se terminer normalement ; les liens à jouer redeviendront
          actifs à la reprise.
        </p>
      ) : null}

      <ForfeitNotifier
        tournamentId={tournament.id}
        forfeitedGames={overview.forfeitedGames}
        hasWaitingGames={hasWaitingGames}
        showWaitingTip={syncEnabled && !isPaused}
      />

      {!isPaused && overview.tempo ? (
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

      {/* Séries de phase finale */}
      {knockoutMatches.length > 0 ? (
        <section className="space-y-5 animate-reveal-delay-1">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
              Phase finale
            </h2>
            <p className="text-xs text-ink-muted">
              Séries de 3 parties (1 / 0,5 / 0) avec Armageddon en cas
              d&apos;égalité.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {knockoutMatches.map((match) => {
              const pA = match.playerAId ? playerMap.get(match.playerAId) : null;
              const pB = match.playerBId ? playerMap.get(match.playerBId) : null;
              const winner = match.winnerId ? playerMap.get(match.winnerId) : null;
              const isFinal = match.phase === "finale";

              return (
                <article
                  key={match.id}
                  className={`tdr-card overflow-hidden ${
                    isFinal ? "border-gold-border" : ""
                  }`}
                >
                  <div
                    className={`flex items-center justify-between border-b border-line px-4 py-3 ${
                      isFinal ? "bg-gold-soft/40" : "bg-surface"
                    }`}
                  >
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ${
                        isFinal ? "text-gold" : "text-ink-secondary"
                      }`}
                    >
                      {isFinal ? <CrownIcon className="h-3.5 w-3.5" /> : null}
                      {PHASE_LABELS[match.phase] ?? match.phase}
                    </span>
                    <span className="text-xs font-medium text-ink tabular-nums">
                      {match.series
                        ? `Série : ${formatSeriesScore(match.series.scoreA)} – ${formatSeriesScore(match.series.scoreB)}`
                        : "En attente"}
                    </span>
                  </div>

                  <div className="p-4 space-y-4">
                    <div className="flex items-center justify-between gap-3 text-base font-semibold">
                      <span
                        className={`truncate ${
                          winner && pA && winner.id === pA.id
                            ? "text-win"
                            : winner && pA
                              ? "text-ink-muted"
                              : "text-ink"
                        }`}
                      >
                        {pA?.displayName ?? "À déterminer"}
                      </span>
                      <span className="shrink-0 text-xs font-normal uppercase tracking-widest text-ink-muted">
                        vs
                      </span>
                      <span
                        className={`truncate text-right ${
                          winner && pB && winner.id === pB.id
                            ? "text-win"
                            : winner && pB
                              ? "text-ink-muted"
                              : "text-ink"
                        }`}
                      >
                        {pB?.displayName ?? "À déterminer"}
                      </span>
                    </div>

                    {winner ? (
                      <p className="text-xs text-ink-secondary">
                        Qualifié :{" "}
                        <strong className="text-gold">{winner.displayName}</strong>
                      </p>
                    ) : null}

                    {match.games.length === 0 ? (
                      <p className="text-xs text-ink-muted">
                        Aucune partie créée pour le moment.
                      </p>
                    ) : (
                      <ul className="divide-y divide-line/80 rounded-lg border border-line bg-page/70 text-xs">
                        {match.games.map((game) => {
                          const w = playerMap.get(game.whitePlayerId);
                          const b = playerMap.get(game.blackPlayerId);
                          return (
                            <li
                              key={game.id}
                              className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5"
                            >
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-ink">
                                    {game.isArmageddon
                                      ? "Armageddon"
                                      : `Partie ${game.gameNumber}`}
                                  </span>
                                  <GameStatusBadge status={game.status} />
                                </div>
                                <p className="text-ink-secondary">
                                  Blancs : {w?.displayName ?? "?"} · Noirs :{" "}
                                  {b?.displayName ?? "?"}
                                </p>
                                {!isPaused &&
                                game.status === "creee" &&
                                game.noShow ? (
                                  <p className="text-[11px] font-medium text-gold tabular-nums">
                                    Absence de{" "}
                                    {game.noShow.absentSide === "white"
                                      ? `@${w?.lichessUsernameDisplay ?? "Blancs"}`
                                      : `@${b?.lichessUsernameDisplay ?? "Noirs"}`}{" "}
                                    — forfait auto{" "}
                                    <NoShowCountdown
                                      deadlineIso={game.noShow.deadlineIso}
                                      serverNowIso={overview.serverNowIso}
                                    />
                                    .
                                  </p>
                                ) : null}
                              </div>

                              {game.status === "terminee" ? (
                                <span className="font-semibold text-ink tabular-nums">
                                  {formatKnockoutResult(
                                    game.result,
                                    game.isArmageddon
                                  )}
                                  {game.lichessStatus === "forfeit" ? (
                                    <span className="ml-1.5 text-[11px] font-medium text-loss">
                                      (forfait)
                                    </span>
                                  ) : null}
                                </span>
                              ) : game.status === "creee" && isPaused ? (
                                <span className="text-xs font-medium text-gold">
                                  En pause
                                </span>
                              ) : game.lichessUrl &&
                                (game.status === "creee" ||
                                  game.status === "en_cours") ? (
                                <LichessGameLink
                                  tournamentId={tournament.id}
                                  gameId={game.id}
                                  href={game.lichessUrl}
                                  label={getGameActionLabel(
                                    match.phase,
                                    game.status,
                                    game.isArmageddon
                                  )}
                                  className="tdr-btn-primary px-3 py-1.5 text-xs"
                                  iconClassName="h-3 w-3"
                                />
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Matchs de poules */}
      {roundNumbers.length > 0 ? (
        <section className="space-y-8 animate-reveal-delay-2">
          {roundNumbers.map((roundNum) => {
            const roundItems = groupMatches.filter((m) => m.round === roundNum);
            const finishedCount = roundItems.filter(
              (m) => m.status === "termine" || m.status === "annule"
            ).length;
            const totalCount = roundItems.length;
            const allRoundFinished =
              totalCount > 0 && finishedCount === totalCount;
            const remainingCount = totalCount - finishedCount;
            const progressPct =
              totalCount > 0
                ? Math.round((finishedCount / totalCount) * 100)
                : 0;
            const isLastRound = roundNum >= overview.maxGroupRound;
            const isCurrent =
              tournament.status === "poules" &&
              roundNum === tournament.currentGroupRound;

            return (
              <div key={roundNum} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
                  <div className="space-y-0.5">
                    <h2 className="font-display text-2xl font-semibold text-ink">
                      Phase des poules — Match n°{roundNum}
                    </h2>
                    {groups.length > 1 ? (
                      <p className="text-xs text-ink-muted">
                        Tous les matchs n°{roundNum} ({groups.length} poules)
                        sont lancés en même temps.
                      </p>
                    ) : null}
                  </div>
                  {isCurrent && !allRoundFinished ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-win-border bg-win-soft px-2.5 py-0.5 text-xs font-medium text-win tabular-nums">
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-win"
                        aria-hidden="true"
                      />
                      En cours · {finishedCount}/{totalCount}
                    </span>
                  ) : allRoundFinished ? (
                    <span className="inline-flex items-center rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-medium text-ink-secondary tabular-nums">
                      Terminé · {finishedCount}/{totalCount}
                    </span>
                  ) : null}
                </div>

                {isCurrent && !allRoundFinished ? (
                  <div className="rounded-lg border border-gold-border bg-gold-soft/50 px-4 py-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <p className="text-ink">
                        <strong className="font-semibold tabular-nums">
                          {finishedCount} / {totalCount}
                        </strong>{" "}
                        matchs terminés —{" "}
                        {isLastRound
                          ? `la phase finale démarrera dès la fin du dernier match n°${roundNum}`
                          : `les matchs n°${roundNum + 1} démarreront dès la fin du dernier match n°${roundNum}`}
                        {isPaused ? " (après la reprise)." : "."}
                      </p>
                      <span className="font-medium text-gold tabular-nums">
                        {remainingCount}{" "}
                        {remainingCount > 1 ? "restants" : "restant"}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-card">
                      <div
                        className="h-full rounded-full bg-win transition-all duration-300"
                        style={{ width: `${Math.min(100, progressPct)}%` }}
                      />
                    </div>
                  </div>
                ) : null}

                <div className="grid gap-4 md:grid-cols-2">
                  {roundItems.map((match) => {
                    const game = match.games[0];
                    const white = game
                      ? playerMap.get(game.whitePlayerId)
                      : match.playerAId
                        ? playerMap.get(match.playerAId)
                        : null;
                    const black = game
                      ? playerMap.get(game.blackPlayerId)
                      : match.playerBId
                        ? playerMap.get(match.playerBId)
                        : null;
                    const gName = match.groupId
                      ? groupNameById.get(match.groupId)
                      : null;
                    const isFinished = game?.status === "terminee";
                    const scores = isFinished
                      ? formatGroupResultScore(game?.result ?? null)
                      : null;
                    const whiteWon = isFinished && game?.result === "white";
                    const blackWon = isFinished && game?.result === "black";

                    return (
                      <article
                        key={match.id}
                        className="tdr-card overflow-hidden flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-line bg-surface px-4 py-2.5 text-xs">
                          <span className="font-medium text-ink-secondary">
                            Match n°{roundNum}
                            {gName ? ` · Poule ${gName}` : ""}
                          </span>
                          <GameStatusBadge status={game?.status ?? "a_creer"} />
                        </div>

                        <div className="divide-y divide-line/70 px-4">
                          {/* Blancs */}
                          <div className="flex items-center justify-between gap-3 py-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                aria-hidden="true"
                                className="h-3 w-3 shrink-0 rounded-[2px] border border-line-strong bg-white"
                                title="Pièces blanches"
                              />
                              <div className="min-w-0">
                                <p
                                  className={`truncate text-sm font-medium ${
                                    whiteWon
                                      ? "text-win"
                                      : blackWon
                                        ? "text-ink-muted"
                                        : "text-ink"
                                  }`}
                                >
                                  {white?.displayName ?? "?"}
                                </p>
                                <p className="text-[11px] text-ink-muted">
                                  Blancs
                                  {white
                                    ? ` · @${white.lichessUsernameDisplay}`
                                    : ""}
                                </p>
                              </div>
                            </div>
                            {scores ? (
                              <span
                                className={`shrink-0 text-sm font-semibold tabular-nums ${
                                  whiteWon
                                    ? "text-win"
                                    : blackWon
                                      ? "text-loss"
                                      : "text-ink-secondary"
                                }`}
                              >
                                {scores.white}
                              </span>
                            ) : null}
                          </div>

                          {/* Noirs */}
                          <div className="flex items-center justify-between gap-3 py-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                aria-hidden="true"
                                className="h-3 w-3 shrink-0 rounded-[2px] border border-ink bg-[#1c2432]"
                                title="Pièces noires"
                              />
                              <div className="min-w-0">
                                <p
                                  className={`truncate text-sm font-medium ${
                                    blackWon
                                      ? "text-win"
                                      : whiteWon
                                        ? "text-ink-muted"
                                        : "text-ink"
                                  }`}
                                >
                                  {black?.displayName ?? "?"}
                                </p>
                                <p className="text-[11px] text-ink-muted">
                                  Noirs
                                  {black
                                    ? ` · @${black.lichessUsernameDisplay}`
                                    : ""}
                                </p>
                              </div>
                            </div>
                            {scores ? (
                              <span
                                className={`shrink-0 text-sm font-semibold tabular-nums ${
                                  blackWon
                                    ? "text-win"
                                    : whiteWon
                                      ? "text-loss"
                                      : "text-ink-secondary"
                                }`}
                              >
                                {scores.black}
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex flex-col gap-2 border-t border-line bg-surface/60 px-4 py-3">
                          {isFinished && scores ? (
                            <span className="text-xs font-medium text-ink-secondary tabular-nums">
                              {scores.label}
                              {game?.lichessStatus === "forfeit" ? (
                                <span className="ml-1.5 text-loss">
                                  · Forfait (absence 1 min)
                                </span>
                              ) : null}
                            </span>
                          ) : game?.status === "creee" && isPaused ? (
                            <span className="text-xs font-medium text-gold">
                              Tournoi en pause — reprise prochaine.
                            </span>
                          ) : game?.lichessUrl &&
                            (game.status === "creee" ||
                              game.status === "en_cours") ? (
                            <LichessGameLink
                              tournamentId={tournament.id}
                              gameId={game.id}
                              href={game.lichessUrl}
                              label={getGameActionLabel(match.phase, game.status)}
                              className="tdr-btn-primary w-full px-3.5 py-2 text-xs sm:w-auto sm:self-start"
                              iconClassName="h-3.5 w-3.5"
                            />
                          ) : (
                            <span className="text-xs text-ink-muted">
                              Lien disponible au lancement des matchs n°{roundNum}.
                            </span>
                          )}

                          {!isPaused &&
                          game?.status === "creee" &&
                          game.noShow ? (
                            <p className="text-[11px] font-medium text-gold tabular-nums">
                              Absence de{" "}
                              {game.noShow.absentSide === "white"
                                ? `@${white?.lichessUsernameDisplay ?? "Blancs"}`
                                : `@${black?.lichessUsernameDisplay ?? "Noirs"}`}{" "}
                              — forfait auto{" "}
                              <NoShowCountdown
                                deadlineIso={game.noShow.deadlineIso}
                                serverNowIso={overview.serverNowIso}
                              />
                              .
                            </p>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>
      ) : knockoutMatches.length === 0 ? (
        <div className="tdr-card p-8 text-center text-sm text-ink-secondary">
          Aucun match programmé pour le moment. Les liens Lichess apparaîtront
          dès le lancement des premiers matchs (toutes poules confondues).
        </div>
      ) : null}
    </div>
  );
}
