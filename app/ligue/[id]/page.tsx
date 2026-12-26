import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { isDatabaseConfigured } from "@/db";
import { loadLeagueOverview } from "@/lib/league-data";
import {
  WEEKDAY_OPTIONS,
  formatLeagueClock,
} from "@/lib/league-schedule";
import { AutoSync } from "@/components/AutoSync";
import {
  ArrowRightIcon,
  CalendarIcon,
  CrownIcon,
} from "@/components/ChessIcons";
import { ForfeitNotifier } from "@/components/ForfeitNotifier";
import { LichessGameLink } from "@/components/LichessGameLink";
import { LocalDateTime } from "@/components/LocalDateTime";
import { NoShowCountdown } from "@/components/NoShowCountdown";
import { GameStatusBadge, LeagueStatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

function formatMatchDays(days: number[]): string {
  const byValue = new Map<number, string>(
    WEEKDAY_OPTIONS.map((d) => [d.value, d.short])
  );
  return days.map((d) => byValue.get(d) ?? String(d)).join(" · ");
}

function formatResultLabel(result: "white" | "black" | "draw" | null): {
  white: string;
  black: string;
  label: string;
} {
  if (result === "white") {
    return { white: "1", black: "0", label: "Victoire Blancs (3 – 0 pts)" };
  }
  if (result === "black") {
    return { white: "0", black: "1", label: "Victoire Noirs (0 – 3 pts)" };
  }
  if (result === "draw") {
    return { white: "½", black: "½", label: "Nul (1 – 1 pt)" };
  }
  return { white: "—", black: "—", label: "" };
}

export default async function LeagueDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success || !isDatabaseConfigured()) {
    notFound();
  }

  const overview = await loadLeagueOverview(id);
  if (!overview) {
    notFound();
  }

  const {
    league,
    isPaused,
    serverNowIso,
    players,
    playerMap,
    rounds,
    matches,
    standings,
    hasFirstPlaceTie,
    forfeitedGames,
    linkedDuel,
  } = overview;

  const nowMs = Date.parse(serverNowIso);

  const syncEnabled =
    league.status === "en_cours" ||
    (league.status === "inscriptions" &&
      league.startsAt.getTime() <= nowMs);

  const waitingMatches = matches.filter((m) => m.status === "creee");
  const hasWaitingGames = waitingMatches.length > 0;
  const noShowDeadlinesIso = waitingMatches
    .map((m) => m.noShow?.deadlineIso)
    .filter((iso): iso is string => Boolean(iso));

  const finishedMatchesCount = matches.filter(
    (m) => m.status === "terminee"
  ).length;
  const isOpen = league.status === "inscriptions";
  const canRegister =
    isOpen &&
    players.length < league.maxPlayers &&
    league.registrationClosesAt.getTime() > nowMs;

  const champion =
    league.status === "terminee" && league.championPlayerId
      ? playerMap.get(league.championPlayerId) ?? null
      : null;

  const sortedRounds = [...rounds].sort((a, b) => {
    const aLive = a.status === "en_cours" ? 0 : a.status === "a_jouer" ? 1 : 2;
    const bLive = b.status === "en_cours" ? 0 : b.status === "a_jouer" ? 1 : 2;
    if (aLive !== bLive) return aLive - bLive;
    return a.roundNumber - b.roundNumber;
  });

  return (
    <div className="space-y-8">
      <AutoSync
        leagueId={league.id}
        enabled={syncEnabled}
        hasWaitingGames={hasWaitingGames}
        noShowDeadlinesIso={noShowDeadlinesIso}
        serverNowIso={serverNowIso}
      />

      <ForfeitNotifier
        tournamentId={league.id}
        forfeitedGames={forfeitedGames}
        hasWaitingGames={hasWaitingGames}
        showWaitingTip={syncEnabled && !isPaused}
      />

      {/* En-tête */}
      <section className="space-y-4 border-b border-line pb-6 animate-reveal">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <LeagueStatusBadge status={league.status} paused={isPaused} />
              <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                <CalendarIcon className="h-3.5 w-3.5" />
                <LocalDateTime iso={league.startsAt.toISOString()} /> →{" "}
                <LocalDateTime iso={league.endsAt.toISOString()} />
              </span>
            </div>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-5xl">
              {league.name}
            </h1>
            <p className="text-sm text-ink-secondary tabular-nums">
              {players.length} / {league.maxPlayers} joueurs · Cadence{" "}
              {formatLeagueClock(
                league.clockLimitSeconds,
                league.clockIncrementSeconds
              )}{" "}
              · Jours : {formatMatchDays(league.matchDays)} à{" "}
              {String(league.matchTimeHour).padStart(2, "0")}h
              {String(league.matchTimeMinute).padStart(2, "0")} (grâce{" "}
              {league.gracePeriodMinutes} min)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canRegister ? (
              <Link
                href={`/ligue/${league.id}/inscription`}
                className="tdr-btn-primary px-4 py-2 text-sm"
              >
                S&apos;inscrire à la ligue
              </Link>
            ) : null}
            {linkedDuel ? (
              <Link
                href={`/duels/${linkedDuel.id}`}
                className="tdr-btn-secondary border-gold-border bg-gold-soft px-4 py-2 text-sm text-gold hover:bg-gold/20"
              >
                <CrownIcon className="h-4 w-4" />
                <span>Accéder au Duel pour le Trône</span>
              </Link>
            ) : null}
          </div>
        </div>
      </section>

      {/* Champion de la ligue -> Duel */}
      {champion ? (
        <section className="rounded-2xl border border-gold-border bg-gradient-to-br from-card via-card to-gold-soft/45 p-6 sm:p-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between animate-reveal">
          <div className="flex items-center gap-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-gold-border bg-gold-soft text-gold">
              <CrownIcon className="h-7 w-7" />
            </span>
            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">
                Challenger officiel qualifié
              </p>
              <h2 className="font-display text-3xl font-semibold text-ink">
                {champion.displayName}
              </h2>
              <p className="text-xs text-ink-secondary">
                @{champion.lichessUsernameDisplay}
                {league.reigningKingName
                  ? ` · Défie le Roi ${league.reigningKingName}`
                  : ""}
              </p>
            </div>
          </div>

          {linkedDuel ? (
            <Link
              href={`/duels/${linkedDuel.id}`}
              className="tdr-btn-primary px-5 py-2.5 text-sm"
            >
              <span>Voir le Duel pour le Trône</span>
              <ArrowRightIcon className="h-4 w-4" />
            </Link>
          ) : null}
        </section>
      ) : null}

      {isPaused && league.status !== "terminee" ? (
        <p className="rounded-lg border border-gold-border bg-gold-soft px-4 py-3 text-sm text-ink">
          <strong className="text-gold">Ligue en pause</strong> — l&apos;ouverture
          des prochaines journées et les forfaits automatiques sont suspendus
          jusqu&apos;à la reprise.
        </p>
      ) : null}

      {hasFirstPlaceTie && league.status === "en_cours" ? (
        <p className="rounded-lg border border-gold-border bg-gold-soft px-4 py-3 text-sm text-ink">
          <strong className="text-gold">Égalité en tête</strong> — deux joueurs
          ou plus terminent à égalité parfaite pour la place de Challenger. Une
          décision de l&apos;organisateur est attendue.
        </p>
      ) : null}

      {/* Statistiques */}
      <section className="grid gap-3 grid-cols-2 sm:grid-cols-4 animate-reveal-delay-1">
        <div className="tdr-card px-4 py-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
            Participants
          </p>
          <p className="mt-1 text-xl font-semibold text-ink tabular-nums">
            {players.length}
            <span className="text-sm font-normal text-ink-muted">
              /{league.maxPlayers}
            </span>
          </p>
        </div>
        <div className="tdr-card px-4 py-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
            Journées
          </p>
          <p className="mt-1 text-xl font-semibold text-ink tabular-nums">
            {rounds.length > 0 ? rounds.length : "—"}
          </p>
        </div>
        <div className="tdr-card px-4 py-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
            Matchs joués
          </p>
          <p className="mt-1 text-xl font-semibold text-win tabular-nums">
            {matches.length > 0
              ? `${finishedMatchesCount} / ${matches.length}`
              : "—"}
          </p>
        </div>
        <div className="tdr-card px-4 py-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
            Roi en titre
          </p>
          <p className="mt-1 truncate text-sm font-semibold text-gold">
            {league.reigningKingName ?? "À désigner"}
          </p>
        </div>
      </section>

      {/* Classement général (type Ligue 1 / Premier League) */}
      <section className="space-y-4 animate-reveal-delay-1">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
              Classement de la Ligue
            </h2>
            <p className="text-xs text-ink-muted">
              Le 1er décroche le billet unique pour affronter le Roi · Victoire
              3 pts · Nulle 1 pt · Défaite 0 pt
            </p>
          </div>
        </div>

        {players.length === 0 ? (
          <div className="tdr-card p-6 text-sm text-ink-secondary">
            Aucun joueur inscrit pour le moment.
          </div>
        ) : (
          <div className="tdr-card overflow-hidden">
            <div className="overflow-x-auto tdr-scroll">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-line bg-surface text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="px-3.5 py-3 w-12 text-center">#</th>
                    <th className="px-3.5 py-3">Joueur</th>
                    <th className="px-2.5 py-3 text-center">J</th>
                    <th className="px-2.5 py-3 text-center">V</th>
                    <th className="px-2.5 py-3 text-center">N</th>
                    <th className="px-2.5 py-3 text-center">D</th>
                    <th className="px-4 py-3 text-right">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/80">
                  {standings.map((row) => {
                    const isLeader = row.rank === 1 && row.played > 0;
                    const username =
                      playerMap.get(row.playerId)?.lichessUsername ??
                      row.lichessUsernameDisplay.toLowerCase();

                    return (
                      <tr
                        key={row.playerId}
                        className={`transition-colors hover:bg-card-hover/60 ${
                          isLeader ? "bg-gold-soft/45" : ""
                        }`}
                      >
                        <td className="px-3.5 py-3 text-center tabular-nums">
                          <span
                            className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                              isLeader
                                ? "border border-gold-border bg-gold-soft text-gold"
                                : "text-ink-muted"
                            }`}
                          >
                            {row.rank}
                          </span>
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/ligue/${league.id}/joueur/${encodeURIComponent(username)}`}
                              className="font-medium text-ink hover:text-gold hover:underline"
                            >
                              {row.displayName}
                            </Link>
                            <span className="text-xs text-ink-muted">
                              @{row.lichessUsernameDisplay}
                            </span>
                            {isLeader ? (
                              <span className="rounded border border-gold-border bg-gold-soft px-1.5 py-0.5 text-[10px] font-semibold text-gold">
                                Challenger
                              </span>
                            ) : null}
                            {row.needsTiebreakDecision ? (
                              <span className="rounded border border-gold-border bg-gold-soft px-1.5 py-0.5 text-[10px] font-medium text-gold">
                                Égalité
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-2.5 py-3 text-center tabular-nums text-ink-secondary">
                          {row.played}
                        </td>
                        <td className="px-2.5 py-3 text-center tabular-nums text-win">
                          {row.wins}
                        </td>
                        <td className="px-2.5 py-3 text-center tabular-nums text-ink-secondary">
                          {row.draws}
                        </td>
                        <td className="px-2.5 py-3 text-center tabular-nums text-loss/90">
                          {row.losses}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-ink">
                          {row.points}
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

      {/* Calendrier aller-retour des journées */}
      {sortedRounds.length > 0 ? (
        <section className="space-y-6 animate-reveal-delay-2">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
              Calendrier des journées (Aller / Retour)
            </h2>
            <p className="text-xs text-ink-muted">
              Les liens Lichess ouvrent le matin du jour J. Le forfait
              automatique (1 min d&apos;absence) ne s&apos;active qu&apos;après
              l&apos;heure officielle + {league.gracePeriodMinutes} min de grâce.
            </p>
          </div>

          <div className="space-y-6">
            {sortedRounds.map((round) => {
              const half = Math.ceil(rounds.length / 2);
              const legLabel =
                round.roundNumber <= half ? "Phase Aller" : "Phase Retour";
              const graceReached = round.graceEndsAt.getTime() <= nowMs;

              return (
                <div key={round.id} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
                    <div>
                      <h3 className="font-display text-xl font-semibold text-ink">
                        Journée {round.roundNumber}{" "}
                        <span className="font-sans text-xs font-medium text-ink-muted">
                          · {legLabel}
                        </span>
                      </h3>
                      <p className="text-xs text-ink-secondary">
                        Rendez-vous officiel :{" "}
                        <strong className="text-ink">
                          <LocalDateTime iso={round.scheduledAt.toISOString()} />
                        </strong>
                        {!graceReached && round.status === "en_cours" ? (
                          <span className="ml-2 text-ink-muted">
                            (jeu libre ouvert · grâce jusqu&apos;à{" "}
                            <LocalDateTime
                              iso={round.graceEndsAt.toISOString()}
                            />
                            )
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-medium text-ink-secondary">
                      {round.status === "termine"
                        ? "Terminée"
                        : round.status === "en_cours"
                          ? "En cours"
                          : "Planifiée"}
                    </span>
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    {round.matches.map((match) => {
                      const white = playerMap.get(match.whitePlayerId);
                      const black = playerMap.get(match.blackPlayerId);
                      const isFinished = match.status === "terminee";
                      const score = isFinished
                        ? formatResultLabel(match.result)
                        : null;

                      return (
                        <article
                          key={match.id}
                          className="tdr-card p-4 space-y-3 flex flex-col justify-between"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-ink-muted">
                              {white?.displayName ?? "?"} vs{" "}
                              {black?.displayName ?? "?"}
                            </span>
                            <GameStatusBadge status={match.status} />
                          </div>

                          <div className="space-y-1.5 text-sm">
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-ink">
                                Blancs : {white?.displayName ?? "?"}
                              </span>
                              {score ? (
                                <span className="font-semibold tabular-nums">
                                  {score.white}
                                </span>
                              ) : null}
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-ink">
                                Noirs : {black?.displayName ?? "?"}
                              </span>
                              {score ? (
                                <span className="font-semibold tabular-nums">
                                  {score.black}
                                </span>
                              ) : null}
                            </div>
                          </div>

                          <div className="border-t border-line pt-2.5 flex flex-col gap-1.5">
                            {isFinished && score ? (
                              <span className="text-xs text-ink-secondary">
                                {score.label}
                                {match.lichessStatus === "forfeit" ? (
                                  <span className="ml-1.5 text-loss">
                                    · Forfait
                                  </span>
                                ) : null}
                              </span>
                            ) : match.status === "creee" && isPaused ? (
                              <span className="text-xs font-medium text-gold">
                                En pause
                              </span>
                            ) : match.lichessUrl &&
                              (match.status === "creee" ||
                                match.status === "en_cours") ? (
                              <LichessGameLink
                                tournamentId={league.id}
                                gameId={match.id}
                                href={match.lichessUrl}
                                label={
                                  match.status === "en_cours"
                                    ? "Regarder le match"
                                    : "Aller vers le match"
                                }
                                className="tdr-btn-primary w-fit px-3.5 py-1.5 text-xs"
                              />
                            ) : (
                              <span className="text-xs text-ink-muted">
                                Lien créé automatiquement le{" "}
                                <LocalDateTime
                                  iso={round.opensAt.toISOString()}
                                />
                              </span>
                            )}

                            {!isPaused &&
                            match.status === "creee" &&
                            match.noShow ? (
                              <p className="text-[11px] font-medium text-gold tabular-nums">
                                Absence de{" "}
                                {match.noShow.absentSide === "white"
                                  ? `@${white?.lichessUsernameDisplay ?? "Blancs"}`
                                  : `@${black?.lichessUsernameDisplay ?? "Noirs"}`}{" "}
                                — forfait auto{" "}
                                <NoShowCountdown
                                  deadlineIso={match.noShow.deadlineIso}
                                  serverNowIso={serverNowIso}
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
          </div>
        </section>
      ) : (
        <div className="tdr-card p-6 text-sm text-ink-secondary">
          Le calendrier aller-retour complet (avec les dates et heures de chaque
          journée) apparaîtra dès la clôture des inscriptions (
          <LocalDateTime iso={league.registrationClosesAt.toISOString()} />
          ).
        </div>
      )}
    </div>
  );
}
