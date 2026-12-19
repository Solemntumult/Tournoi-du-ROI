import Link from "next/link";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/db";
import { games, matches, players, tournaments } from "@/db/schema";
import { evaluateSeries } from "@/lib/series";
import {
  ArrowRightIcon,
  CalendarIcon,
  CrownIcon,
} from "@/components/ChessIcons";
import { LocalDateTime } from "@/components/LocalDateTime";

export const dynamic = "force-dynamic";

interface ChampionRecord {
  tournamentId: string;
  tournamentName: string;
  endedAt: Date;
  winnerId: string;
  winnerName: string;
  winnerLichessUsername: string;
  winnerLichessDisplay: string;
  finalistName: string | null;
  finalScoreLabel: string | null;
}

function formatScore(score: number): string {
  return Number.isInteger(score)
    ? String(score)
    : score.toFixed(1).replace(".", ",");
}

async function loadChampions(): Promise<{
  configured: boolean;
  error: string | null;
  champions: ChampionRecord[];
}> {
  if (!isDatabaseConfigured()) {
    return { configured: false, error: null, champions: [] };
  }

  try {
    const db = getDb();
    if (!db) {
      return { configured: false, error: null, champions: [] };
    }

    const finishedTournaments = await db
      .select({
        id: tournaments.id,
        name: tournaments.name,
        updatedAt: tournaments.updatedAt,
      })
      .from(tournaments)
      .where(eq(tournaments.status, "termine"))
      .orderBy(desc(tournaments.updatedAt));

    if (finishedTournaments.length === 0) {
      return { configured: true, error: null, champions: [] };
    }

    const tournamentIds = finishedTournaments.map((t) => t.id);
    const finalMatches = await db
      .select()
      .from(matches)
      .where(eq(matches.phase, "finale"));

    const finalsByTournament = new Map(
      finalMatches
        .filter((m) => tournamentIds.includes(m.tournamentId) && m.winnerId)
        .map((m) => [m.tournamentId, m])
    );

    const relevantMatchIds = Array.from(finalsByTournament.values()).map(
      (m) => m.id
    );

    const [playerRows, finalGames] = await Promise.all([
      db
        .select({
          id: players.id,
          displayName: players.displayName,
          lichessUsername: players.lichessUsername,
          lichessUsernameDisplay: players.lichessUsernameDisplay,
        })
        .from(players)
        .where(inArray(players.tournamentId, tournamentIds)),
      relevantMatchIds.length > 0
        ? db
            .select()
            .from(games)
            .where(inArray(games.matchId, relevantMatchIds))
        : Promise.resolve([]),
    ]);

    const playerMap = new Map(playerRows.map((p) => [p.id, p]));
    const gamesByMatch = new Map<string, typeof finalGames>();
    for (const g of finalGames) {
      const list = gamesByMatch.get(g.matchId) ?? [];
      list.push(g);
      gamesByMatch.set(g.matchId, list);
    }

    const champions: ChampionRecord[] = [];
    for (const t of finishedTournaments) {
      const finalMatch = finalsByTournament.get(t.id);
      if (!finalMatch || !finalMatch.winnerId) continue;

      const winner = playerMap.get(finalMatch.winnerId);
      if (!winner) continue;

      const finalistId =
        finalMatch.playerAId === finalMatch.winnerId
          ? finalMatch.playerBId
          : finalMatch.playerAId;
      const finalist = finalistId ? playerMap.get(finalistId) : null;

      let finalScoreLabel: string | null = null;
      if (finalMatch.playerAId && finalMatch.playerBId) {
        const evaluation = evaluateSeries(
          gamesByMatch.get(finalMatch.id) ?? [],
          finalMatch.playerAId,
          finalMatch.playerBId
        );
        const wScore =
          finalMatch.playerAId === finalMatch.winnerId
            ? evaluation.scoreA
            : evaluation.scoreB;
        const lScore =
          finalMatch.playerAId === finalMatch.winnerId
            ? evaluation.scoreB
            : evaluation.scoreA;
        finalScoreLabel = `${formatScore(wScore)} – ${formatScore(lScore)}${
          evaluation.decidedByArmageddon ? " (Armageddon)" : ""
        }`;
      }

      champions.push({
        tournamentId: t.id,
        tournamentName: t.name,
        endedAt: finalMatch.updatedAt ?? t.updatedAt,
        winnerId: winner.id,
        winnerName: winner.displayName,
        winnerLichessUsername: winner.lichessUsername,
        winnerLichessDisplay: winner.lichessUsernameDisplay,
        finalistName: finalist?.displayName ?? null,
        finalScoreLabel,
      });
    }

    return { configured: true, error: null, champions };
  } catch {
    return {
      configured: true,
      error: "Impossible de charger le palmarès pour le moment.",
      champions: [],
    };
  }
}

export default async function RoiDuMoisPage() {
  const { configured, error, champions } = await loadChampions();
  const [current, ...archives] = champions;

  return (
    <div className="space-y-12">
      {/* En-tête */}
      <section className="space-y-3 border-b border-line pb-7 animate-reveal">
        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-gold">
          <CrownIcon className="h-4 w-4" />
          <span>Palmarès officiel</span>
        </p>
        <h1 className="font-display text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
          Le Roi du Mois
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary sm:text-base">
          Honneur aux vainqueurs des éditions du Tournoi du Roi, Club
          d&apos;échecs d&apos;Epac.
        </p>
      </section>

      {!configured ? (
        <section className="tdr-card p-6 text-sm text-ink-secondary">
          La base de données n&apos;est pas encore configurée.
        </section>
      ) : error ? (
        <section className="tdr-card border-loss-border p-6 text-sm text-loss">
          {error}
        </section>
      ) : !current ? (
        <section className="tdr-card p-12 text-center space-y-4 animate-reveal-delay-1">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-gold-border bg-gold-soft text-gold">
            <CrownIcon className="h-7 w-7" />
          </span>
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl font-semibold text-ink">
              Le trône attend son premier Roi
            </h2>
            <p className="mx-auto max-w-md text-sm text-ink-secondary">
              Dès qu&apos;un tournoi sera terminé, son champion sera couronné et
              inscrit dans ce palmarès.
            </p>
          </div>
          <div className="pt-2">
            <Link href="/" className="tdr-btn-secondary px-4 py-2 text-sm">
              <span>Voir les tournois</span>
              <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </div>
        </section>
      ) : (
        <>
          {/* Champion actuel (podium principal) */}
          <section className="relative overflow-hidden rounded-2xl border border-gold-border bg-gradient-to-br from-card via-card to-gold-soft/45 chess-grid-subtle p-7 sm:p-10 lg:p-12 animate-reveal-delay-1">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-gold/10 blur-3xl"
            />

            <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-5">
                <div className="flex items-center gap-3.5">
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-gold-border bg-gold-soft text-gold">
                    <CrownIcon className="h-8 w-8" />
                  </span>
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-gold">
                      Champion actuel
                    </p>
                    <p className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                      <CalendarIcon className="h-3.5 w-3.5" />
                      <LocalDateTime iso={current.endedAt.toISOString()} />
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <h2 className="font-display text-4xl font-semibold tracking-tight text-ink sm:text-6xl">
                    {current.winnerName}
                  </h2>
                  <p className="text-sm text-ink-secondary sm:text-base">
                    <a
                      href={`https://lichess.org/@/${encodeURIComponent(current.winnerLichessDisplay)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-gold hover:underline"
                    >
                      @{current.winnerLichessDisplay}
                    </a>{" "}
                    · {current.tournamentName}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Link
                    href={`/t/${current.tournamentId}?details=1`}
                    className="tdr-btn-primary px-5 py-2.5 text-sm"
                  >
                    <span>Voir le tournoi</span>
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                  <Link
                    href={`/t/${current.tournamentId}`}
                    className="tdr-btn-secondary px-5 py-2.5 text-sm"
                  >
                    Page de célébration
                  </Link>
                </div>
              </div>

              {current.finalistName || current.finalScoreLabel ? (
                <div className="rounded-xl border border-line bg-card/90 p-6 space-y-3 min-w-[240px] shadow-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">
                    Résultat de la finale
                  </p>
                  {current.finalScoreLabel ? (
                    <p className="font-display text-3xl font-semibold text-gold tabular-nums">
                      {current.finalScoreLabel}
                    </p>
                  ) : null}
                  {current.finalistName ? (
                    <p className="text-sm text-ink-secondary">
                      Finaliste :{" "}
                      <span className="font-medium text-ink">
                        {current.finalistName}
                      </span>
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </section>

          {/* Archives des anciens champions */}
          {archives.length > 0 ? (
            <section className="space-y-5 animate-reveal-delay-2">
              <div className="flex items-end justify-between border-b border-line pb-3">
                <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
                  Anciens champions
                </h2>
                <span className="text-xs text-ink-muted tabular-nums">
                  {archives.length} titre{archives.length > 1 ? "s" : ""}
                </span>
              </div>

              <div className="divide-y divide-line tdr-card overflow-hidden">
                {archives.map((entry) => (
                  <Link
                    key={entry.tournamentId}
                    href={`/t/${entry.tournamentId}?details=1`}
                    className="group flex flex-col gap-3 px-5 py-4 hover:bg-card-hover/70 transition-colors sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-display text-2xl font-semibold text-ink group-hover:text-gold transition-colors">
                          {entry.winnerName}
                        </span>
                        <span className="text-xs text-ink-muted">
                          @{entry.winnerLichessDisplay}
                        </span>
                      </div>
                      <p className="text-xs text-ink-secondary">
                        {entry.tournamentName}
                        {entry.finalistName
                          ? ` · Finale vs ${entry.finalistName}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      {entry.finalScoreLabel ? (
                        <span className="rounded border border-gold-border bg-gold-soft px-2.5 py-1 font-semibold text-gold tabular-nums">
                          {entry.finalScoreLabel}
                        </span>
                      ) : null}
                      <span className="text-ink-muted">
                        <LocalDateTime iso={entry.endedAt.toISOString()} />
                      </span>
                      <ArrowRightIcon className="h-4 w-4 text-ink-muted group-hover:text-gold transition-colors" />
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
