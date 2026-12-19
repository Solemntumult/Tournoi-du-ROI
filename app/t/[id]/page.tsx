import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { groups, players, tournaments } from "@/db/schema";
import {
  TOURNAMENT_STATUS_LABELS,
  formatBracketSummary,
  formatClock,
  getGroupBalanceWarning,
} from "@/lib/tournament-rules";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export default async function TournamentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    notFound();
  }

  const db = getDb();
  if (!db) {
    notFound();
  }

  const [tournament] = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.id, id))
    .limit(1);

  if (!tournament) {
    notFound();
  }

  const [registeredPlayers, tournamentGroups] = await Promise.all([
    db
      .select({
        id: players.id,
        displayName: players.displayName,
        lichessUsername: players.lichessUsername,
        lichessUsernameDisplay: players.lichessUsernameDisplay,
        groupId: players.groupId,
        createdAt: players.createdAt,
      })
      .from(players)
      .where(eq(players.tournamentId, id))
      .orderBy(asc(players.createdAt)),
    db
      .select({
        id: groups.id,
        name: groups.name,
      })
      .from(groups)
      .where(eq(groups.tournamentId, id))
      .orderBy(asc(groups.name)),
  ]);

  const isOpen = tournament.status === "inscriptions";
  const isFull = registeredPlayers.length >= tournament.playerCount;
  const effectivePlayerCount =
    tournamentGroups.length > 0
      ? registeredPlayers.length
      : tournament.playerCount;
  const warning = getGroupBalanceWarning(
    effectivePlayerCount,
    tournament.groupCount
  );
  const bracketSummary = formatBracketSummary(
    effectivePlayerCount,
    tournament.groupCount,
    tournament.qualifiersPerGroup
  );

  const playersByGroup = new Map<string, typeof registeredPlayers>();
  for (const player of registeredPlayers) {
    if (!player.groupId) continue;
    const list = playersByGroup.get(player.groupId) ?? [];
    list.push(player);
    playersByGroup.set(player.groupId, list);
  }

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
            {TOURNAMENT_STATUS_LABELS[tournament.status] ?? tournament.status}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {tournament.name}
          </h1>
          <p className="text-sm text-ink-secondary tabular-nums">
            {registeredPlayers.length} / {tournament.playerCount} joueurs ·{" "}
            {tournament.groupCount} poules · {bracketSummary}
          </p>
        </div>

        {isOpen && !isFull ? (
          <Link
            href={`/t/${tournament.id}/inscription`}
            className="inline-flex w-fit items-center rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover transition-colors"
          >
            S&apos;inscrire au tournoi
          </Link>
        ) : null}
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-line bg-surface px-4 py-3">
          <p className="text-xs text-ink-muted">Cadence des matchs</p>
          <p className="mt-1 text-base font-semibold text-ink tabular-nums">
            {formatClock(
              tournament.clockLimitSeconds,
              tournament.clockIncrementSeconds
            )}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface px-4 py-3">
          <p className="text-xs text-ink-muted">Armageddon</p>
          <p className="mt-1 text-base font-semibold text-ink tabular-nums">
            {formatClock(
              tournament.armageddonLimitSeconds,
              tournament.armageddonIncrementSeconds
            )}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface px-4 py-3">
          <p className="text-xs text-ink-muted">Barème de poule</p>
          <p className="mt-1 text-base font-semibold text-ink tabular-nums">
            3 / 1 / 0
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface px-4 py-3">
          <p className="text-xs text-ink-muted">Fenêtre par journée</p>
          <p className="mt-1 text-base font-semibold text-ink tabular-nums">
            {tournament.roundWindowHours} h
          </p>
        </div>
      </section>

      {warning ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          {warning}
        </p>
      ) : null}

      {tournamentGroups.length > 0 ? (
        <section className="space-y-4">
          <h2 className="text-base font-semibold text-ink">Poules</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {tournamentGroups.map((group) => {
              const members = playersByGroup.get(group.id) ?? [];
              return (
                <div
                  key={group.id}
                  className="overflow-hidden rounded-lg border border-line bg-surface"
                >
                  <div className="flex items-center justify-between border-b border-line bg-page px-4 py-2.5">
                    <h3 className="text-sm font-semibold text-ink">
                      Poule {group.name}
                    </h3>
                    <span className="text-xs text-ink-muted tabular-nums">
                      {members.length} joueurs
                    </span>
                  </div>
                  <ul className="divide-y divide-line text-sm">
                    {members.map((player) => (
                      <li
                        key={player.id}
                        className="flex items-center justify-between px-4 py-2.5"
                      >
                        <span className="font-medium text-ink">
                          {player.displayName}
                        </span>
                        <a
                          href={`https://lichess.org/@/${encodeURIComponent(player.lichessUsernameDisplay)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-accent hover:underline"
                        >
                          {player.lichessUsernameDisplay}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">
              Joueurs inscrits
            </h2>
            <span className="text-xs text-ink-muted tabular-nums">
              {registeredPlayers.length} / {tournament.playerCount}
            </span>
          </div>

          {registeredPlayers.length === 0 ? (
            <div className="rounded-lg border border-line bg-surface p-6 text-sm text-ink-secondary">
              Aucun joueur inscrit pour le moment.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-line bg-surface">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line bg-page text-xs font-medium text-ink-secondary">
                  <tr>
                    <th className="px-4 py-2.5 w-14">#</th>
                    <th className="px-4 py-2.5">Joueur</th>
                    <th className="px-4 py-2.5">Compte Lichess</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {registeredPlayers.map((player, index) => (
                    <tr key={player.id}>
                      <td className="px-4 py-2.5 text-ink-muted tabular-nums">
                        {index + 1}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-ink">
                        {player.displayName}
                      </td>
                      <td className="px-4 py-2.5">
                        <a
                          href={`https://lichess.org/@/${encodeURIComponent(player.lichessUsernameDisplay)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-accent hover:underline"
                        >
                          {player.lichessUsernameDisplay}
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
