import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { isDatabaseConfigured } from "@/db";
import { loadLeagueOverview } from "@/lib/league-data";
import { AutoSync } from "@/components/AutoSync";
import { ArrowLeftIcon } from "@/components/ChessIcons";
import { ForfeitNotifier } from "@/components/ForfeitNotifier";
import { LichessGameLink } from "@/components/LichessGameLink";
import { LocalDateTime } from "@/components/LocalDateTime";
import { NoShowCountdown } from "@/components/NoShowCountdown";
import { GameStatusBadge, LeagueStatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

function formatOutcome(
  result: "white" | "black" | "draw" | null,
  isWhite: boolean,
  lichessStatus?: string | null
): { label: string; toneClass: string } {
  if (!result) return { label: "—", toneClass: "text-ink-muted" };
  if (result === "draw") {
    return { label: "Match nul", toneClass: "text-ink-secondary" };
  }
  const won = (result === "white" && isWhite) || (result === "black" && !isWhite);
  const suffix = lichessStatus === "forfeit" ? " (forfait)" : "";
  return won
    ? { label: `Victoire${suffix}`, toneClass: "text-win" }
    : { label: `Défaite${suffix}`, toneClass: "text-loss" };
}

export default async function LeaguePlayerPage({
  params,
}: {
  params: Promise<{ id: string; username: string }>;
}) {
  const { id, username } = await params;
  if (!uuidSchema.safeParse(id).success || !isDatabaseConfigured()) {
    notFound();
  }

  const overview = await loadLeagueOverview(id);
  if (!overview) {
    notFound();
  }

  const normalized = decodeURIComponent(username).trim().toLowerCase();
  const player = overview.players.find((p) => p.lichessUsername === normalized);
  if (!player) {
    notFound();
  }

  const { league, isPaused, serverNowIso, playerMap, rounds, standings, forfeitedGames } =
    overview;
  const standing = standings.find((s) => s.playerId === player.id) ?? null;

  const mySchedule = rounds.map((round) => {
    const match = round.matches.find(
      (m) => m.whitePlayerId === player.id || m.blackPlayerId === player.id
    );
    return { round, match: match ?? null };
  });

  const activeEntry =
    mySchedule.find(
      ({ match }) =>
        match &&
        (match.status === "creee" || match.status === "en_cours") &&
        Boolean(match.lichessUrl)
    ) ?? null;

  const myWaiting = mySchedule
    .map((e) => e.match)
    .filter((m): m is NonNullable<typeof m> => Boolean(m && m.status === "creee"));
  const hasWaitingGames = myWaiting.length > 0;
  const noShowDeadlinesIso = myWaiting
    .map((m) => m.noShow?.deadlineIso)
    .filter((iso): iso is string => Boolean(iso));

  const syncEnabled = league.status === "en_cours";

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
        currentPlayerId={player.id}
        hasWaitingGames={hasWaitingGames}
        showWaitingTip={syncEnabled && !isPaused}
      />

      <section className="space-y-4 border-b border-line pb-6 animate-reveal">
        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
          <Link
            href={`/ligue/${league.id}`}
            className="inline-flex items-center gap-1.5 hover:text-gold transition-colors"
          >
            <ArrowLeftIcon className="h-3.5 w-3.5" />
            <span>{league.name}</span>
          </Link>
          <LeagueStatusBadge status={league.status} paused={isPaused} />
        </div>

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
      </section>

      {activeEntry && activeEntry.match && activeEntry.match.lichessUrl ? (
        <section className="tdr-card border-gold-border bg-gradient-to-r from-card to-gold-soft/30 p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between animate-reveal-delay-1">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
              Match ouvert — Journée {activeEntry.round.roundNumber}
            </p>
            <p className="font-display text-2xl font-semibold text-ink">
              {(() => {
                const isWhite =
                  activeEntry.match.whitePlayerId === player.id;
                const oppId = isWhite
                  ? activeEntry.match.blackPlayerId
                  : activeEntry.match.whitePlayerId;
                const opp = playerMap.get(oppId);
                return `vs ${opp?.displayName ?? "?"} (${isWhite ? "Blancs" : "Noirs"})`;
              })()}
            </p>
            <p className="text-xs text-ink-secondary">
              Heure officielle :{" "}
              <LocalDateTime
                iso={activeEntry.round.scheduledAt.toISOString()}
              />
            </p>
            {!isPaused && activeEntry.match.noShow ? (
              <p className="text-xs font-medium text-gold tabular-nums">
                Adversaire absent après grâce — forfait{" "}
                <NoShowCountdown
                  deadlineIso={activeEntry.match.noShow.deadlineIso}
                  serverNowIso={serverNowIso}
                />
                .
              </p>
            ) : null}
          </div>

          {isPaused ? (
            <span className="rounded-md border border-gold-border bg-gold-soft px-4 py-2 text-xs font-medium text-gold">
              En pause
            </span>
          ) : (
            <LichessGameLink
              tournamentId={league.id}
              gameId={activeEntry.match.id}
              href={activeEntry.match.lichessUrl}
              label={
                activeEntry.match.status === "en_cours"
                  ? "Regarder le match"
                  : "Aller vers le match"
              }
              className="tdr-btn-primary w-fit px-5 py-2.5 text-sm"
              iconClassName="h-4 w-4"
            />
          )}
        </section>
      ) : null}

      {standing ? (
        <section className="grid gap-3 grid-cols-2 sm:grid-cols-5 animate-reveal-delay-1">
          <div className="tdr-card px-4 py-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
              Classement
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

      <section className="space-y-4 animate-reveal-delay-2">
        <h2 className="font-display text-2xl font-semibold text-ink">
          Calendrier du mois
        </h2>

        {mySchedule.length === 0 ? (
          <div className="tdr-card p-6 text-sm text-ink-secondary">
            Le calendrier sera affiché dès le lancement de la ligue.
          </div>
        ) : (
          <div className="tdr-card overflow-hidden">
            <div className="overflow-x-auto tdr-scroll">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-line bg-surface text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Journée</th>
                    <th className="px-4 py-3">Date &amp; Heure</th>
                    <th className="px-4 py-3">Adversaire</th>
                    <th className="px-4 py-3">Couleur</th>
                    <th className="px-4 py-3 text-right">Statut / Résultat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/80">
                  {mySchedule.map(({ round, match }) => {
                    if (!match) {
                      return (
                        <tr key={round.id}>
                          <td className="px-4 py-3 tabular-nums text-ink-secondary">
                            J{round.roundNumber}
                          </td>
                          <td className="px-4 py-3 text-ink-secondary">
                            <LocalDateTime
                              iso={round.scheduledAt.toISOString()}
                            />
                          </td>
                          <td colSpan={3} className="px-4 py-3 text-ink-muted">
                            Exempt (repos sur cette journée)
                          </td>
                        </tr>
                      );
                    }

                    const isWhite = match.whitePlayerId === player.id;
                    const opp = playerMap.get(
                      isWhite ? match.blackPlayerId : match.whitePlayerId
                    );
                    const outcome = formatOutcome(
                      match.result,
                      isWhite,
                      match.lichessStatus
                    );

                    return (
                      <tr key={round.id} className="hover:bg-card-hover/50">
                        <td className="px-4 py-3 tabular-nums text-ink-secondary">
                          J{round.roundNumber}
                        </td>
                        <td className="px-4 py-3 text-ink-secondary">
                          <LocalDateTime
                            iso={round.scheduledAt.toISOString()}
                          />
                        </td>
                        <td className="px-4 py-3 font-medium text-ink">
                          {opp ? (
                            <Link
                              href={`/ligue/${league.id}/joueur/${encodeURIComponent(opp.lichessUsername)}`}
                              className="hover:text-gold hover:underline"
                            >
                              {opp.displayName}
                            </Link>
                          ) : (
                            "?"
                          )}
                        </td>
                        <td className="px-4 py-3 text-ink-secondary">
                          {isWhite ? "Blancs" : "Noirs"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {match.status === "terminee" ? (
                            <span className={`font-semibold ${outcome.toneClass}`}>
                              {outcome.label}
                            </span>
                          ) : match.status === "creee" && isPaused ? (
                            <span className="text-gold font-medium">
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
                                  ? "Regarder"
                                  : "Jouer"
                              }
                              className="inline-flex items-center gap-1 font-medium text-gold hover:underline"
                              iconClassName="h-3 w-3"
                            />
                          ) : (
                            <GameStatusBadge status={match.status} />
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
