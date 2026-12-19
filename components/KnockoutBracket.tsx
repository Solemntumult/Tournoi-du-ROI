import { PHASE_LABELS, getGameActionLabel } from "@/lib/bracket";
import type { LoadedMatch, LoadedPlayer } from "@/lib/tournament-data";
import {
  ChevronDownIcon,
  CrownIcon,
  ExternalLinkIcon,
} from "@/components/ChessIcons";

const PHASE_ORDER = ["seizieme", "huitieme", "quart", "demi", "finale"] as const;

function formatSeriesScore(score: number): string {
  return Number.isInteger(score)
    ? String(score)
    : score.toFixed(1).replace(".", ",");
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
    <section className="space-y-5 animate-reveal-delay-1">
      <div className="space-y-1">
        <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
          Arbre des phases finales
        </h2>
        <p className="text-xs text-ink-muted">
          Séries en 3 parties avec arrêt anticipé · Armageddon en cas
          d&apos;égalité (nulle = victoire des Noirs)
        </p>
      </div>

      <div className="rounded-2xl border border-line bg-surface/70 p-4 sm:p-6 overflow-x-auto tdr-scroll">
        <div
          className="grid min-w-max"
          style={{
            gridTemplateColumns: `repeat(${columns.length}, minmax(252px, 1fr))`,
            columnGap: "2.25rem",
          }}
        >
          {columns.map((col, colIndex) => {
            const isFinalColumn = col.phase === "finale";
            const hasNextColumn = colIndex < columns.length - 1;
            const hasPrevColumn = colIndex > 0;

            return (
              <div key={col.phase} className="flex flex-col gap-4">
                <div
                  className={`flex items-center justify-between border-b pb-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] ${
                    isFinalColumn
                      ? "border-gold-border text-gold"
                      : "border-line text-ink-muted"
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {isFinalColumn ? <CrownIcon className="h-3.5 w-3.5" /> : null}
                    {col.label}
                  </span>
                  <span className="tabular-nums opacity-75">
                    {col.items.length}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-around gap-5 py-1">
                  {col.items.map((match, itemIndex) => {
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
                    const aLost = match.status === "termine" && bWon;
                    const bLost = match.status === "termine" && aWon;
                    const isEvenPairTop = itemIndex % 2 === 0;

                    return (
                      <div key={match.id} className="relative flex items-center">
                        {/* Connecteur entrant */}
                        {hasPrevColumn ? (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute -left-[1.125rem] top-1/2 h-px w-[1.125rem] bg-line-strong"
                          />
                        ) : null}

                        <article
                          className={`w-full overflow-hidden rounded-lg border transition-colors ${
                            isFinalColumn
                              ? "border-gold-border bg-gradient-to-br from-card to-gold-soft/35 shadow-sm"
                              : activeGame
                                ? "border-gold-border/60 bg-card"
                                : "border-line bg-card"
                          }`}
                        >
                          <div className="divide-y divide-line/80 text-sm">
                            {/* Joueur A */}
                            <div
                              className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 ${
                                aWon
                                  ? isFinalColumn
                                    ? "bg-gold-soft/50 text-ink font-semibold"
                                    : "bg-win-soft/45 text-ink font-semibold"
                                  : aLost
                                    ? "text-ink-muted"
                                    : "text-ink"
                              }`}
                            >
                              <span className="truncate flex items-center gap-1.5">
                                {aWon && isFinalColumn ? (
                                  <CrownIcon className="h-3.5 w-3.5 shrink-0 text-gold" />
                                ) : null}
                                <span className="truncate">
                                  {playerA ? playerA.displayName : "À déterminer"}
                                </span>
                              </span>
                              <span
                                className={`shrink-0 tabular-nums text-xs font-semibold ${
                                  aWon
                                    ? isFinalColumn
                                      ? "text-gold"
                                      : "text-win"
                                    : aLost
                                      ? "text-ink-muted"
                                      : "text-ink-secondary"
                                }`}
                              >
                                {playerA && playerB
                                  ? formatSeriesScore(scoreA)
                                  : "—"}
                              </span>
                            </div>

                            {/* Joueur B */}
                            <div
                              className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 ${
                                bWon
                                  ? isFinalColumn
                                    ? "bg-gold-soft/50 text-ink font-semibold"
                                    : "bg-win-soft/45 text-ink font-semibold"
                                  : bLost
                                    ? "text-ink-muted"
                                    : "text-ink"
                              }`}
                            >
                              <span className="truncate flex items-center gap-1.5">
                                {bWon && isFinalColumn ? (
                                  <CrownIcon className="h-3.5 w-3.5 shrink-0 text-gold" />
                                ) : null}
                                <span className="truncate">
                                  {playerB ? playerB.displayName : "À déterminer"}
                                </span>
                              </span>
                              <span
                                className={`shrink-0 tabular-nums text-xs font-semibold ${
                                  bWon
                                    ? isFinalColumn
                                      ? "text-gold"
                                      : "text-win"
                                    : bLost
                                      ? "text-ink-muted"
                                      : "text-ink-secondary"
                                }`}
                              >
                                {playerA && playerB
                                  ? formatSeriesScore(scoreB)
                                  : "—"}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/80 bg-surface/80 px-3.5 py-1.5 text-[11px]">
                            <span
                              className={
                                activeGame?.status === "en_cours"
                                  ? "inline-flex items-center gap-1.5 font-medium text-win"
                                  : "text-ink-muted"
                              }
                            >
                              {activeGame?.status === "en_cours" ? (
                                <span
                                  className="h-1.5 w-1.5 rounded-full bg-win"
                                  aria-hidden="true"
                                />
                              ) : null}
                              {match.status === "termine"
                                ? armageddon?.status === "terminee"
                                  ? "Terminé · Armageddon"
                                  : "Terminé"
                                : activeGame
                                  ? activeGame.status === "en_cours"
                                    ? activeGame.isArmageddon
                                      ? "Armageddon en cours"
                                      : `Partie ${activeGame.gameNumber} en cours`
                                    : activeGame.isArmageddon
                                      ? "Armageddon ouvert"
                                      : `Partie ${activeGame.gameNumber} ouverte`
                                  : "En attente"}
                            </span>
                            {activeGame?.lichessUrl ? (
                              <a
                                href={activeGame.lichessUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-gold hover:text-gold-hover transition-colors"
                              >
                                <span>
                                  {getGameActionLabel(
                                    match.phase,
                                    activeGame.status,
                                    activeGame.isArmageddon
                                  )}
                                </span>
                                <ExternalLinkIcon className="h-3 w-3" />
                              </a>
                            ) : null}
                          </div>
                        </article>

                        {/* Connecteurs sortants */}
                        {hasNextColumn ? (
                          <>
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute -right-[1.125rem] top-1/2 h-px w-[1.125rem] bg-line-strong"
                            />
                            {col.items.length > 1 ? (
                              <span
                                aria-hidden="true"
                                className={`pointer-events-none absolute -right-[1.125rem] w-px bg-line-strong ${
                                  isEvenPairTop
                                    ? "top-1/2 h-[calc(50%+1.25rem)]"
                                    : "bottom-1/2 h-[calc(50%+1.25rem)]"
                                }`}
                              />
                            ) : null}
                          </>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section secondaire repliable : joueurs éliminés */}
      {eliminatedPlayers.length > 0 ? (
        <details className="tdr-card group overflow-hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-xs font-medium text-ink-secondary hover:bg-card-hover/50 transition-colors">
            <span>
              Joueurs éliminés{" "}
              <span className="ml-1 text-ink-muted tabular-nums">
                ({eliminatedPlayers.length})
              </span>
            </span>
            <ChevronDownIcon className="h-4 w-4 text-ink-muted transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <div className="border-t border-line bg-surface/50 px-4 py-3.5">
            <div className="flex flex-wrap gap-2">
              {eliminatedPlayers.map((player) => (
                <span
                  key={player.id}
                  className="inline-flex items-center rounded-md border border-line bg-card px-2.5 py-1 text-xs text-ink-muted"
                >
                  {player.displayName}
                </span>
              ))}
            </div>
          </div>
        </details>
      ) : null}
    </section>
  );
}
