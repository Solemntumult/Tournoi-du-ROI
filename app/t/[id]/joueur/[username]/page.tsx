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

function formatPlayerGameOutcome(
  result: "white" | "black" | "draw" | null,
  isWhite: boolean,
  isArmageddon: boolean
): string {
  if (!result) return "—";
  if (result === "draw") {
    if (isArmageddon) {
      return isWhite ? "Nulle (défaite Armageddon)" : "Nulle (victoire Armageddon)";
    }
    return "Nulle";
  }
  const won = (result === "white" && isWhite) || (result === "black" && !isWhite);
  return won ? "Victoire" : "Défaite";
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

  const { tournament, playerMap, groups, groupMatches, knockoutMatches } = overview;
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

  const syncEnabled =
    tournament.status === "poules" || tournament.status === "phase_finale";

  return (
    <div className="space-y-8">
      <AutoSync tournamentId={tournament.id} enabled={syncEnabled} />

      <section className="space-y-3 border-b border-line pb-6">
        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
          <Link href={`/t/${tournament.id}`} className="hover:text-ink">
            ← {tournament.name}
          </Link>
          <span>·</span>
          <span>{TOURNAMENT_STATUS_LABELS[tournament.status] ?? tournament.status}</span>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              {player.displayName}
            </h1>
            <p className="text-sm text-ink-secondary">
              Compte Lichess :{" "}
              <a
                href={`https://lichess.org/@/${encodeURIComponent(player.lichessUsernameDisplay)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-accent hover:underline"
              >
                {player.lichessUsernameDisplay}
              </a>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {playerGroup ? (
              <span className="rounded border border-line bg-surface px-2.5 py-1 font-medium text-ink-secondary">
                Poule {playerGroup.name}
              </span>
            ) : null}
            {isBestThird ? (
              <span className="rounded border border-line-strong bg-page px-2.5 py-1 font-medium text-ink">
                Qualifié (meilleur 3e)
              </span>
            ) : isQualified && playerGroup?.isComplete ? (
              <span className="rounded border border-accent/40 bg-page px-2.5 py-1 font-medium text-accent">
                Qualifié
              </span>
            ) : null}
          </div>
        </div>
      </section>

      {nextGameEntry ? (
        <section className="rounded-lg border border-accent/30 bg-surface p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-accent">
              Prochaine partie
            </p>
            <p className="text-base font-semibold text-ink">
              {nextGameEntry.match.phase === "poule"
                ? `Phase des poules - Match n°${nextGameEntry.match.round}`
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
              return (
                <p className="text-sm text-ink-secondary">
                  Contre{" "}
                  <strong className="text-ink">
                    {opp?.displayName ?? "?"}
                  </strong>{" "}
                  · Vous jouez les{" "}
                  <strong className="text-ink">
                    {isWhite ? "Blancs" : "Noirs"}
                  </strong>
                </p>
              );
            })()}
          </div>
          {nextGameEntry.game.lichessUrl ? (
            <a
              href={nextGameEntry.game.lichessUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-fit items-center rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover transition-colors"
            >
              Rejoindre sur Lichess
            </a>
          ) : null}
        </section>
      ) : null}

      {standing ? (
        <section className="grid gap-3 grid-cols-2 sm:grid-cols-5">
          <div className="rounded-lg border border-line bg-surface px-4 py-3">
            <p className="text-xs text-ink-muted">Rang poule</p>
            <p className="mt-1 text-lg font-semibold text-ink tabular-nums">
              {standing.rank}e
            </p>
          </div>
          <div className="rounded-lg border border-line bg-surface px-4 py-3">
            <p className="text-xs text-ink-muted">Points</p>
            <p className="mt-1 text-lg font-semibold text-ink tabular-nums">
              {standing.points}
            </p>
          </div>
          <div className="rounded-lg border border-line bg-surface px-4 py-3">
            <p className="text-xs text-ink-muted">Victoires</p>
            <p className="mt-1 text-lg font-semibold text-ink tabular-nums">
              {standing.wins}
            </p>
          </div>
          <div className="rounded-lg border border-line bg-surface px-4 py-3">
            <p className="text-xs text-ink-muted">Nulles</p>
            <p className="mt-1 text-lg font-semibold text-ink tabular-nums">
              {standing.draws}
            </p>
          </div>
          <div className="rounded-lg border border-line bg-surface px-4 py-3">
            <p className="text-xs text-ink-muted">Défaites</p>
            <p className="mt-1 text-lg font-semibold text-ink tabular-nums">
              {standing.losses}
            </p>
          </div>
        </section>
      ) : null}

      {myKnockoutMatches.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-ink">
            Matchs de phase finale
          </h2>
          <div className="space-y-3">
            {myKnockoutMatches.map((match) => {
              const oppId =
                match.playerAId === player.id ? match.playerBId : match.playerAId;
              const opp = oppId ? playerMap.get(oppId) : null;
              return (
                <div
                  key={match.id}
                  className="rounded-lg border border-line bg-surface overflow-hidden"
                >
                  <div className="flex items-center justify-between border-b border-line bg-page px-4 py-2.5 text-xs">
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
                    <ul className="divide-y divide-line text-xs">
                      {match.games.map((g) => {
                        const isWhite = g.whitePlayerId === player.id;
                        return (
                          <li
                            key={g.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                          >
                            <span className="text-ink-secondary">
                              <strong className="text-ink">
                                {g.isArmageddon
                                  ? "Armageddon"
                                  : `Partie ${g.gameNumber}`}
                              </strong>{" "}
                              · {isWhite ? "Blancs" : "Noirs"}
                            </span>
                            {g.status === "terminee" ? (
                              <span className="font-semibold text-ink">
                                {formatPlayerGameOutcome(
                                  g.result,
                                  isWhite,
                                  g.isArmageddon
                                )}
                              </span>
                            ) : g.lichessUrl &&
                              (g.status === "creee" || g.status === "en_cours") ? (
                              <a
                                href={g.lichessUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-medium text-accent underline underline-offset-2"
                              >
                                Jouer sur Lichess
                              </a>
                            ) : (
                              <span className="text-ink-muted">
                                {GAME_STATUS_LABELS[g.status] ?? g.status}
                              </span>
                            )}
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

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">
          Matchs de poule
        </h2>
        {myGroupMatches.length === 0 ? (
          <div className="rounded-lg border border-line bg-surface p-6 text-sm text-ink-secondary">
            Aucun match de poule programmé pour le moment.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-line bg-page text-xs font-medium text-ink-secondary">
                <tr>
                  <th className="px-4 py-2.5">Journée</th>
                  <th className="px-4 py-2.5">Adversaire</th>
                  <th className="px-4 py-2.5">Couleur</th>
                  <th className="px-4 py-2.5 text-right">Statut / Résultat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {myGroupMatches.map((match) => {
                  const game = match.games[0];
                  const isWhite = game
                    ? game.whitePlayerId === player.id
                    : match.playerAId === player.id;
                  const oppId = isWhite
                    ? (game?.blackPlayerId ?? match.playerBId)
                    : (game?.whitePlayerId ?? match.playerAId);
                  const opp = oppId ? playerMap.get(oppId) : null;

                  return (
                    <tr key={match.id}>
                      <td className="px-4 py-2.5 tabular-nums text-ink-secondary">
                        Match n°{match.round}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-ink">
                        {opp ? (
                          <Link
                            href={`/t/${tournament.id}/joueur/${encodeURIComponent(opp.lichessUsername)}`}
                            className="hover:text-accent hover:underline"
                          >
                            {opp.displayName}
                          </Link>
                        ) : (
                          "?"
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-ink-secondary">
                        {isWhite ? "Blancs" : "Noirs"}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {game?.status === "terminee" ? (
                          <span className="font-semibold text-ink">
                            {formatPlayerGameOutcome(game.result, isWhite, false)}
                          </span>
                        ) : game?.lichessUrl &&
                          (game.status === "creee" ||
                            game.status === "en_cours") ? (
                          <a
                            href={game.lichessUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-accent underline underline-offset-2"
                          >
                            Jouer sur Lichess
                          </a>
                        ) : (
                          <span className="text-ink-muted">
                            {game
                              ? GAME_STATUS_LABELS[game.status] ?? game.status
                              : "À jouer"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
