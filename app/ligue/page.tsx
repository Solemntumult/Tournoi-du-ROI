import Link from "next/link";
import { desc, sql } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/db";
import { challengerLeagues, challengerPlayers } from "@/db/schema";
import { formatLeagueClock } from "@/lib/league-schedule";
import { getPausedLeagueIds } from "@/lib/league-sync";
import { getCurrentReigningKing } from "@/lib/throne";
import {
  ArrowRightIcon,
  CalendarIcon,
  CrownIcon,
  UsersIcon,
} from "@/components/ChessIcons";
import { LocalDateTime } from "@/components/LocalDateTime";
import { LeagueStatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function ChallengerLeaguesPage() {
  const configured = isDatabaseConfigured();
  const db = configured ? getDb() : null;

  const [leagues, playerCounts, reigningKing] = db
    ? await Promise.all([
        db
          .select()
          .from(challengerLeagues)
          .orderBy(desc(challengerLeagues.createdAt)),
        db
          .select({
            leagueId: challengerPlayers.leagueId,
            count: sql<number>`count(*)::int`,
          })
          .from(challengerPlayers)
          .groupBy(challengerPlayers.leagueId),
        getCurrentReigningKing(),
      ])
    : [[], [], null];

  const countByLeague = new Map(
    playerCounts.map((r) => [r.leagueId, Number(r.count) || 0])
  );
  const pausedIds = db
    ? await getPausedLeagueIds(leagues.map((l) => l.id))
    : new Set<string>();

  return (
    <div className="space-y-10">
      <section className="space-y-4 border-b border-line pb-7 animate-reveal">
        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-gold">
          <CrownIcon className="h-4 w-4" />
          <span>Championnat mensuel · Aller-Retour</span>
        </p>
        <h1 className="font-display text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
          Ligue des Challengers
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary sm:text-base">
          Championnat en matchs aller-retour sur le mois (barème 3 / 1 / 0). Le
          premier du classement obtient le droit exclusif d&apos;affronter le
          Roi en titre dans un Duel pour le Trône.
        </p>
      </section>

      {reigningKing ? (
        <section className="tdr-card border-gold-border/70 bg-gradient-to-r from-card via-card to-gold-soft/35 p-5 sm:p-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between animate-reveal">
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-gold-border bg-gold-soft text-gold">
              <CrownIcon className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
                Roi à détrôner ce mois-ci
              </p>
              <p className="font-display text-2xl font-semibold text-ink">
                {reigningKing.displayName}{" "}
                <span className="font-sans text-sm font-normal text-ink-muted">
                  (@{reigningKing.lichessUsernameDisplay})
                </span>
              </p>
            </div>
          </div>
          <Link href="/roi-du-mois" className="tdr-btn-secondary px-4 py-2 text-xs">
            <span>Voir le trône</span>
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </Link>
        </section>
      ) : null}

      {!configured ? (
        <div className="tdr-card p-6 text-sm text-ink-secondary">
          Base de données non configurée.
        </div>
      ) : leagues.length === 0 ? (
        <div className="tdr-card p-10 text-center space-y-3">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-ink-muted">
            <CrownIcon className="h-5 w-5" />
          </span>
          <p className="text-sm font-medium text-ink">
            Aucune Ligue des Challengers créée pour le moment.
          </p>
          <p className="text-xs text-ink-secondary">
            L&apos;organisateur peut lancer une ligue mensuelle depuis
            l&apos;espace Administration.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 animate-reveal-delay-1">
          {leagues.map((league) => {
            const registeredCount = countByLeague.get(league.id) ?? 0;
            const isPaused = pausedIds.has(league.id);
            return (
              <Link
                key={league.id}
                href={`/ligue/${league.id}`}
                className="tdr-card-interactive group flex flex-col justify-between gap-5 p-6"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-display text-2xl font-semibold text-ink leading-snug group-hover:text-gold transition-colors">
                      {league.name}
                    </h2>
                    <LeagueStatusBadge status={league.status} paused={isPaused} />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-secondary">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <UsersIcon className="h-3.5 w-3.5 text-ink-muted" />
                      {registeredCount} inscrit{registeredCount > 1 ? "s" : ""}
                    </span>
                    <span className="tabular-nums">
                      Cadence{" "}
                      {formatLeagueClock(
                        league.clockLimitSeconds,
                        league.clockIncrementSeconds
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarIcon className="h-3.5 w-3.5 text-ink-muted" />
                      <LocalDateTime iso={league.startsAt.toISOString()} />
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-line pt-4 text-sm font-medium text-ink-secondary group-hover:text-gold transition-colors">
                  <span>
                    {league.status === "inscriptions"
                      ? "Voir la ligue & s'inscrire"
                      : league.status === "terminee"
                        ? "Voir le classement final"
                        : "Suivre le classement et les journées"}
                  </span>
                  <ArrowRightIcon className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
