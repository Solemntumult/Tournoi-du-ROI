import { PHASE_LABELS } from "@/lib/bracket";
import type { LoadedMatch, LoadedPlayer } from "@/lib/tournament-data";

const PHASE_ORDER = ["seizieme", "huitieme", "quart", "demi", "finale"] as const;

function formatSeriesScore(score: number): string {
  return Number.isInteger(score) ? String(score) : score.toFixed(1).replace(".", ",");
}

export function KnockoutBracket({
  matches,
  playerMap,
  eliminatedPlayers,
}: {
  matches: LoadedMatch[];
  playerMap: Map<string, LoadedPlayer>;
  eliminatedPlayers: LoadedPlayer[];
}) {
  const columns = PHASE_ORDER.map((phase) => ({
    phase,
    label: PHASE_LABELS[phase] ?? phase,
    items: matches
      .filter((m) => m.phase === phase)
      .sort((a, b) => (a.bracketSlot ?? a.round) - (b.bracketSlot ?? b.round)),
  })).filter((col) => col.items.length > 0);

  if (columns.length === 0) return null;

  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-ink">
          Arbre de la phase finale
        </h2>
        <p className="text-xs text-ink-secondary">
          Séries en 3 parties (victoire 1, nulle 0,5, défaite 0) avec arrêt
          anticipé. En cas d&apos;égalité : Armageddon (les Noirs gagnent en cas
          de nulle).
        </p>
      </div>

      <div className="overflow-x-auto pb-2">
        <div
          className="grid gap-6 min-w-max"
          style={{
            gridTemplateColumns: `repeat(${columns.length}, minmax(240px, 1fr))`,
          }}
        >
          {columns.map((col) => (
            <div key={col.phase} className="flex flex-col gap-4">
              <div className="border-b border-line pb-2 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                {col.label}
              </div>

              <div className="flex flex-1 flex-col justify-around gap-5">
                {col.items.map((match) => {
                  const playerA = match.playerAId
                    ? playerMap.get(match.playerAId)
                    : null;
                  const playerB = match.playerBId
                    ? playerMap.get(match.playerBId)
                    : null;
                  const scoreA = match.series?.scoreA ?? 0;
                  const scoreB = match.series?.scoreB ?? 0;
                  const activeGame = match.games.find(
                    (g) =>
                      (g.status === "creee" || g.status === "en_cours") &&
                      g.lichessUrl
                  );
                  const armageddon = match.games.find((g) => g.isArmageddon);
                  const aWon =
                    match.status === "termine" &&
                    match.winnerId === match.playerAId;
                  const bWon =
                    match.status === "termine" &&
                    match.winnerId === match.playerBId;

                  return (
                    <div
                      key={match.id}
                      className="rounded-lg border border-line bg-surface overflow-hidden"
                    >
                      <div className="divide-y divide-line text-sm">
                        <div
                          className={`flex items-center justify-between gap-2 px-3 py-2.5 ${
                            aWon ? "bg-muted/70 font-semibold text-ink" : "text-ink"
                          }`}
                        >
                          <span className="truncate">
                            {playerA ? playerA.displayName : "À déterminer"}
                          </span>
                          <span className="tabular-nums text-xs font-semibold text-ink-secondary">
                            {playerA && playerB ? formatSeriesScore(scoreA) : "—"}
                          </span>
                        </div>
                        <div
                          className={`flex items-center justify-between gap-2 px-3 py-2.5 ${
                            bWon ? "bg-muted/70 font-semibold text-ink" : "text-ink"
                          }`}
                        >
                          <span className="truncate">
                            {playerB ? playerB.displayName : "À déterminer"}
                          </span>
                          <span className="tabular-nums text-xs font-semibold text-ink-secondary">
                            {playerA && playerB ? formatSeriesScore(scoreB) : "—"}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-page px-3 py-1.5 text-xs">
                        <span className="text-ink-muted">
                          {match.status === "termine"
                            ? armageddon?.status === "terminee"
                              ? "Terminé (Armageddon)"
                              : "Terminé"
                            : activeGame
                              ? activeGame.isArmageddon
                                ? "Armageddon en cours"
                                : `Partie ${activeGame.gameNumber} ouverte`
                              : "En attente"}
                        </span>
                        {activeGame?.lichessUrl ? (
                          <a
                            href={activeGame.lichessUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-accent underline underline-offset-2 hover:text-accent-hover"
                          >
                            Jouer sur Lichess
                          </a>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {eliminatedPlayers.length > 0 ? (
        <div className="rounded-lg border border-line bg-surface p-4 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Joueurs éliminés ({eliminatedPlayers.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            {eliminatedPlayers.map((player) => (
              <span
                key={player.id}
                className="inline-flex items-center rounded border border-line bg-page px-2.5 py-1 text-xs text-ink-secondary"
              >
                {player.displayName}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
