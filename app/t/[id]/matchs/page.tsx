import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { isDatabaseConfigured } from "@/db";
import { PHASE_LABELS } from "@/lib/bracket";
import { loadTournamentOverview } from "@/lib/tournament-data";
import { TOURNAMENT_STATUS_LABELS } from "@/lib/tournament-rules";
import { AutoSync } from "@/components/AutoSync";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const GAME_STATUS_LABELS: Record<string, string> = {
  a_creer: "Non ouvert",
  creee: "À jouer",
  en_cours: "En cours",
  terminee: "Terminé",
  annulee: "Annulé",
  expiree: "Expiré",
};

function formatGroupResult(result: "white" | "black" | "draw" | null): string {
  if (result === "white") return "1 – 0 (3 – 0 pts)";
  if (result === "black") return "0 – 1 (0 – 3 pts)";
  if (result === "draw") return "½ – ½ (1 – 1 pt)";
  return "—";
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

  const { tournament, playerMap, groups, groupMatches, knockoutMatches } =
    overview;
  const groupNameById = new Map(groups.map((g) => [g.id, g.name]));
  const syncEnabled =
    tournament.status === "poules" || tournament.status === "phase_finale";

  // Journées triées : journée courante en premier.
  const roundNumbers = Array.from(
    new Set(groupMatches.map((m) => m.round))
  ).sort((a, b) => {
    if (a === tournament.currentGroupRound) return -1;
    if (b === tournament.currentGroupRound) return 1;
    return a - b;
  });

  return (
    <div className="space-y-8">
      <AutoSync tournamentId={tournament.id} enabled={syncEnabled} />

      <section className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
            {TOURNAMENT_STATUS_LABELS[tournament.status] ?? tournament.status}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Matchs — {tournament.name}
          </h1>
        </div>

        <nav className="flex flex-wrap items-center gap-2 text-sm">
          {tournament.status === "termine" ? (
            <Link
              href={`/t/${tournament.id}`}
              className="rounded-md border border-[#c59b27]/50 bg-page px-3 py-1.5 font-medium text-[#9b7a1a] hover:bg-muted transition-colors"
            >
              Le Roi du Mois
            </Link>
          ) : null}
          <Link
            href={
              tournament.status === "termine"
                ? `/t/${tournament.id}?details=1`
                : `/t/${tournament.id}`
            }
            className="rounded-md border border-line bg-surface px-3 py-1.5 text-ink-secondary hover:bg-muted hover:text-ink transition-colors"
          >
            Classements &amp; Arbre
          </Link>
          <span className="rounded-md border border-accent bg-accent px-3 py-1.5 font-medium text-white">
            Matchs
          </span>
        </nav>
      </section>

      {knockoutMatches.length > 0 ? (
        <section className="space-y-4">
          <h2 className="text-base font-semibold text-ink">Phase finale</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {knockoutMatches.map((match) => {
              const pA = match.playerAId ? playerMap.get(match.playerAId) : null;
              const pB = match.playerBId ? playerMap.get(match.playerBId) : null;
              const winner = match.winnerId ? playerMap.get(match.winnerId) : null;

              return (
                <article
                  key={match.id}
                  className="rounded-lg border border-line bg-surface overflow-hidden"
                >
                  <div className="flex items-center justify-between border-b border-line bg-page px-4 py-2.5">
                    <span className="text-xs font-semibold text-ink">
                      {PHASE_LABELS[match.phase] ?? match.phase}
                    </span>
                    <span className="text-xs text-ink-secondary tabular-nums">
                      {match.series
                        ? `Série : ${match.series.scoreA} – ${match.series.scoreB}`
                        : "En attente"}
                    </span>
                  </div>

                  <div className="p-4 space-y-3">
                    <div className="flex items-center justify-between text-sm font-semibold text-ink">
                      <span>{pA?.displayName ?? "À déterminer"}</span>
                      <span className="text-xs font-normal text-ink-muted">vs</span>
                      <span>{pB?.displayName ?? "À déterminer"}</span>
                    </div>

                    {winner ? (
                      <p className="text-xs text-ink-secondary">
                        Vainqueur :{" "}
                        <strong className="text-ink">{winner.displayName}</strong>
                      </p>
                    ) : null}

                    {match.games.length === 0 ? (
                      <p className="text-xs text-ink-muted">
                        Aucune partie créée pour le moment.
                      </p>
                    ) : (
                      <ul className="divide-y divide-line rounded border border-line text-xs">
                        {match.games.map((game) => {
                          const w = playerMap.get(game.whitePlayerId);
                          const b = playerMap.get(game.blackPlayerId);
                          return (
                            <li
                              key={game.id}
                              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                            >
                              <div className="space-y-0.5">
                                <p className="font-medium text-ink">
                                  {game.isArmageddon
                                    ? "Armageddon"
                                    : `Partie ${game.gameNumber}`}
                                </p>
                                <p className="text-ink-secondary">
                                  Blancs : {w?.displayName ?? "?"} · Noirs :{" "}
                                  {b?.displayName ?? "?"}
                                </p>
                              </div>
                              {game.status === "terminee" ? (
                                <span className="font-semibold text-ink tabular-nums">
                                  {formatKnockoutResult(
                                    game.result,
                                    game.isArmageddon
                                  )}
                                </span>
                              ) : game.lichessUrl &&
                                (game.status === "creee" ||
                                  game.status === "en_cours") ? (
                                <a
                                  href={game.lichessUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center rounded bg-accent px-2.5 py-1 font-medium text-white hover:bg-accent-hover transition-colors"
                                >
                                  Rejoindre Lichess
                                </a>
                              ) : (
                                <span className="text-ink-muted">
                                  {GAME_STATUS_LABELS[game.status] ?? game.status}
                                </span>
                              )}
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

      {roundNumbers.length > 0 ? (
        <section className="space-y-6">
          {roundNumbers.map((roundNum) => {
            const roundItems = groupMatches.filter((m) => m.round === roundNum);
            const isCurrent = roundNum === tournament.currentGroupRound;
            return (
              <div key={roundNum} className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-ink">
                    Phase des poules — Match n°{roundNum}
                  </h2>
                  {isCurrent ? (
                    <span className="rounded border border-accent bg-page px-2 py-0.5 text-xs font-medium text-accent">
                      Journée en cours
                    </span>
                  ) : null}
                </div>

                <div className="grid gap-3 md:grid-cols-2">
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

                    return (
                      <article
                        key={match.id}
                        className="rounded-lg border border-line bg-surface p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                          <span className="font-medium text-ink-secondary">
                            Phase des poules - Match n°{roundNum}
                            {gName ? ` · Poule ${gName}` : ""}
                          </span>
                          <span>
                            {game
                              ? GAME_STATUS_LABELS[game.status] ?? game.status
                              : "À jouer"}
                          </span>
                        </div>

                        <div className="space-y-1 text-sm">
                          <p className="text-ink">
                            <span className="text-xs text-ink-muted mr-2">
                              Blancs
                            </span>
                            <strong className="font-medium">
                              {white?.displayName ?? "?"}
                            </strong>{" "}
                            {white ? (
                              <span className="text-xs text-ink-muted">
                                ({white.lichessUsernameDisplay})
                              </span>
                            ) : null}
                          </p>
                          <p className="text-ink">
                            <span className="text-xs text-ink-muted mr-2">
                              Noirs
                            </span>
                            <strong className="font-medium">
                              {black?.displayName ?? "?"}
                            </strong>{" "}
                            {black ? (
                              <span className="text-xs text-ink-muted">
                                ({black.lichessUsernameDisplay})
                              </span>
                            ) : null}
                          </p>
                        </div>

                        <div className="pt-1">
                          {game?.status === "terminee" ? (
                            <p className="inline-flex rounded border border-line bg-page px-3 py-1.5 text-xs font-semibold text-ink tabular-nums">
                              {formatGroupResult(game.result)}
                            </p>
                          ) : game?.lichessUrl &&
                            (game.status === "creee" ||
                              game.status === "en_cours") ? (
                            <a
                              href={game.lichessUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center rounded-md bg-accent px-3.5 py-1.5 text-xs font-medium text-white hover:bg-accent-hover transition-colors"
                            >
                              Jouer sur Lichess
                            </a>
                          ) : (
                            <span className="text-xs text-ink-muted">
                              Lien disponible à l&apos;ouverture de la journée.
                            </span>
                          )}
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
        <section className="rounded-lg border border-line bg-surface p-6 text-sm text-ink-secondary">
          Aucun match programmé pour le moment. Les liens Lichess apparaîtront
          dès l&apos;ouverture de la première journée par l&apos;organisateur.
        </section>
      ) : null}
    </div>
  );
}
