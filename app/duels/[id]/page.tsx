import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { isDatabaseConfigured } from "@/db";
import { loadDuelOverview } from "@/lib/duel-data";
import { formatLeagueClock } from "@/lib/league-schedule";
import { AutoSync } from "@/components/AutoSync";
import {
  ArrowLeftIcon,
  CalendarIcon,
  CrownIcon,
} from "@/components/ChessIcons";
import { ForfeitNotifier } from "@/components/ForfeitNotifier";
import { LichessGameLink } from "@/components/LichessGameLink";
import { LocalDateTime } from "@/components/LocalDateTime";
import { NoShowCountdown } from "@/components/NoShowCountdown";
import { DuelStatusBadge, GameStatusBadge } from "@/components/StatusBadge";
import { TempoCountdown } from "@/components/TempoCountdown";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

function formatSeriesScore(score: number): string {
  return Number.isInteger(score)
    ? String(score)
    : score.toFixed(1).replace(".", ",");
}

function formatDuelGameResult(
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

export default async function DuelDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ details?: string }>;
}) {
  const [{ id }, resolvedSearch] = await Promise.all([params, searchParams]);
  const showDetails = resolvedSearch.details === "1";

  if (!uuidSchema.safeParse(id).success || !isDatabaseConfigured()) {
    notFound();
  }

  const overview = await loadDuelOverview(id);
  if (!overview) {
    notFound();
  }

  const { duel, isPaused, tempo, serverNowIso, games, series, forfeitedGames } =
    overview;

  const isFinished = duel.status === "termine";
  const scoreSummary = `${formatSeriesScore(series.scoreA)} – ${formatSeriesScore(
    series.scoreB
  )}${series.decidedByArmageddon ? " (Armageddon)" : ""}`;

  // Lorsque le duel est terminé, affiche par défaut la page de victoire/défense.
  if (isFinished && !showDetails && duel.winnerDisplayName) {
    const kingDefended = duel.winnerSide === "king";
    return (
      <div className="relative min-h-[66vh] flex flex-col items-center justify-center py-10 px-2 sm:px-4">
        <section className="w-full max-w-2xl overflow-hidden rounded-2xl border border-gold-border bg-card/95 chess-grid-subtle px-6 py-12 text-center shadow-lg sm:px-14 sm:py-16 space-y-7 animate-reveal">
          <div className="inline-flex items-center gap-2 rounded-full border border-gold-border bg-gold-soft px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">
            <span>
              {kingDefended ? "Trône défendu" : "Nouveau Roi couronné"}
            </span>
          </div>

          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-gold-border bg-gold-soft text-gold">
            <CrownIcon className="h-8 w-8" />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-gold">
              {duel.title}
            </p>
            <h1 className="font-display text-4xl font-semibold tracking-tight text-ink sm:text-6xl">
              {duel.winnerDisplayName}
            </h1>
            {duel.winnerLichessUsernameDisplay ? (
              <p className="text-sm text-ink-secondary">
                <a
                  href={`https://lichess.org/@/${encodeURIComponent(
                    duel.winnerLichessUsernameDisplay
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-gold hover:underline"
                >
                  @{duel.winnerLichessUsernameDisplay}
                </a>
              </p>
            ) : null}
          </div>

          <div className="mx-auto max-w-md rounded-xl border border-line bg-surface/85 px-5 py-4 space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-muted">
              Score du Duel
            </p>
            <p className="font-display text-3xl font-semibold text-gold tabular-nums">
              {scoreSummary}
            </p>
            <p className="text-xs text-ink-secondary">
              {duel.kingDisplayName} (Roi) vs {duel.challengerDisplayName}{" "}
              (Challenger)
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href={`/duels/${duel.id}?details=1`}
              className="tdr-btn-primary px-5 py-2.5 text-sm"
            >
              Voir le détail des 6 parties
            </Link>
            <Link
              href="/roi-du-mois"
              className="tdr-btn-secondary px-5 py-2.5 text-sm"
            >
              Voir Le Roi du Mois
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const waitingGames = games.filter((g) => g.status === "creee");
  const hasWaitingGames = waitingGames.length > 0;
  const noShowDeadlinesIso = waitingGames
    .map((g) => g.noShow?.deadlineIso)
    .filter((iso): iso is string => Boolean(iso));

  const nowMs = Date.parse(serverNowIso);
  const syncEnabled =
    duel.status === "en_cours" ||
    (duel.status === "en_attente" &&
      Boolean(duel.scheduledAt && duel.scheduledAt.getTime() <= nowMs));

  return (
    <div className="space-y-8">
      <AutoSync
        duelId={duel.id}
        enabled={syncEnabled}
        hasWaitingGames={hasWaitingGames}
        noShowDeadlinesIso={noShowDeadlinesIso}
        serverNowIso={serverNowIso}
      />

      <ForfeitNotifier
        tournamentId={duel.id}
        forfeitedGames={forfeitedGames}
        hasWaitingGames={hasWaitingGames}
        showWaitingTip={syncEnabled && !isPaused}
      />

      <section className="space-y-4 border-b border-line pb-6 animate-reveal">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/duels"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-gold transition-colors"
          >
            <ArrowLeftIcon className="h-3.5 w-3.5" />
            <span>Tous les duels</span>
          </Link>
          <div className="flex items-center gap-3">
            <DuelStatusBadge status={duel.status} paused={isPaused} />
            {duel.leagueId ? (
              <Link
                href={`/ligue/${duel.leagueId}`}
                className="text-xs font-medium text-gold hover:underline"
              >
                Voir la Ligue des Challengers →
              </Link>
            ) : null}
          </div>
        </div>

        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-5xl">
          {duel.title}
        </h1>

        <p className="text-sm text-ink-secondary tabular-nums">
          Série en 6 parties (alternance 3B / 3N, arrêt anticipé à 3,5 pts) +
          Armageddon à 3–3 · Cadence{" "}
          {formatLeagueClock(
            duel.clockLimitSeconds,
            duel.clockIncrementSeconds
          )}{" "}
          · Armageddon{" "}
          {formatLeagueClock(
            duel.armageddonLimitSeconds,
            duel.armageddonIncrementSeconds
          )}
        </p>

        {duel.scheduledAt ? (
          <p className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
            <CalendarIcon className="h-3.5 w-3.5" />
            <LocalDateTime iso={duel.scheduledAt.toISOString()} />
          </p>
        ) : null}
      </section>

      {/* Tableau d'affichage Roi vs Challenger */}
      <section className="tdr-card border-gold-border bg-gradient-to-br from-card via-card to-gold-soft/35 p-6 sm:p-8 animate-reveal">
        <div className="grid gap-6 sm:grid-cols-[1fr_auto_1fr] sm:items-center text-center sm:text-left">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
              Roi en titre
            </p>
            <h2 className="font-display text-3xl font-semibold text-ink">
              {duel.kingDisplayName}
            </h2>
            <p className="text-xs text-ink-secondary">
              @{duel.kingLichessUsernameDisplay}
            </p>
          </div>

          <div className="rounded-xl border border-gold-border bg-card px-6 py-4 text-center shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-muted">
              Score
            </p>
            <p className="font-display text-4xl font-semibold text-gold tabular-nums">
              {formatSeriesScore(series.scoreA)} –{" "}
              {formatSeriesScore(series.scoreB)}
            </p>
            {series.decidedByArmageddon ? (
              <p className="text-[11px] font-medium text-ink-secondary">
                Décidé en Armageddon
              </p>
            ) : null}
          </div>

          <div className="space-y-1 sm:text-right">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">
              Challenger
            </p>
            <h2 className="font-display text-3xl font-semibold text-ink">
              {duel.challengerDisplayName}
            </h2>
            <p className="text-xs text-ink-secondary">
              @{duel.challengerLichessUsernameDisplay}
            </p>
          </div>
        </div>
      </section>

      {isPaused && !isFinished ? (
        <p className="rounded-lg border border-gold-border bg-gold-soft px-4 py-3 text-sm text-ink">
          <strong className="text-gold">Duel en pause</strong> — la création des
          prochaines parties est temporairement suspendue.
        </p>
      ) : null}

      {!isPaused && !isFinished && tempo ? (
        <p className="rounded-lg border border-gold-border bg-gold-soft px-4 py-3 text-sm text-ink">
          <strong className="text-gold">Temps de repos</strong> —{" "}
          <TempoCountdown
            duelId={duel.id}
            resumeAtIso={tempo.resumeAtIso}
            serverNowIso={tempo.serverNowIso}
            message={tempo.message}
          />
        </p>
      ) : null}

      {/* Liste des parties */}
      <section className="space-y-4 animate-reveal-delay-1">
        <h2 className="font-display text-2xl font-semibold text-ink">
          Parties du Duel
        </h2>

        {games.length === 0 ? (
          <div className="tdr-card p-6 text-sm text-ink-secondary">
            {duel.status === "en_attente"
              ? "Le Duel n'a pas encore commencé. La Partie 1 sera créée automatiquement au lancement."
              : "Aucune partie créée pour le moment."}
          </div>
        ) : (
          <div className="divide-y divide-line tdr-card overflow-hidden">
            {games.map((game) => {
              const whiteName =
                game.whiteSide === "king"
                  ? duel.kingDisplayName
                  : duel.challengerDisplayName;
              const blackName =
                game.blackSide === "king"
                  ? duel.kingDisplayName
                  : duel.challengerDisplayName;
              const whiteUser =
                game.whiteSide === "king"
                  ? duel.kingLichessUsernameDisplay
                  : duel.challengerLichessUsernameDisplay;
              const blackUser =
                game.blackSide === "king"
                  ? duel.kingLichessUsernameDisplay
                  : duel.challengerLichessUsernameDisplay;

              return (
                <div
                  key={game.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-semibold text-ink">
                        {game.isArmageddon
                          ? "Armageddon (Nulle = victoire Noirs)"
                          : `Partie ${game.gameNumber} / 6`}
                      </span>
                      <GameStatusBadge status={game.status} />
                    </div>
                    <p className="text-xs text-ink-secondary">
                      Blancs : <strong className="text-ink">{whiteName}</strong>{" "}
                      (@{whiteUser}) · Noirs :{" "}
                      <strong className="text-ink">{blackName}</strong> (@
                      {blackUser})
                    </p>
                    {!isPaused && game.status === "creee" && game.noShow ? (
                      <p className="text-[11px] font-medium text-gold tabular-nums">
                        Absence de{" "}
                        {game.noShow.absentSide === "white"
                          ? `@${whiteUser}`
                          : `@${blackUser}`}{" "}
                        — forfait auto{" "}
                        <NoShowCountdown
                          deadlineIso={game.noShow.deadlineIso}
                          serverNowIso={serverNowIso}
                        />
                        .
                      </p>
                    ) : null}
                  </div>

                  {game.status === "terminee" ? (
                    <span className="font-semibold text-sm text-ink tabular-nums">
                      {formatDuelGameResult(game.result, game.isArmageddon)}
                      {game.lichessStatus === "forfeit" ? (
                        <span className="ml-1.5 text-xs text-loss">
                          (forfait)
                        </span>
                      ) : null}
                    </span>
                  ) : game.status === "creee" && isPaused ? (
                    <span className="text-xs font-medium text-gold">
                      En pause
                    </span>
                  ) : game.lichessUrl &&
                    (game.status === "creee" || game.status === "en_cours") ? (
                    <LichessGameLink
                      tournamentId={duel.id}
                      gameId={game.id}
                      href={game.lichessUrl}
                      label={
                        game.status === "en_cours"
                          ? "Regarder la partie"
                          : "Aller vers la partie"
                      }
                      className="tdr-btn-primary w-fit px-4 py-2 text-xs"
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
