import Link from "next/link";
import { desc, sql } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/db";
import { challengerLeagues, players, throneDuels, tournaments } from "@/db/schema";
import { getPausedTournamentIds } from "@/lib/sync";
import { getCurrentReigningKing } from "@/lib/throne";
import {
  ArrowRightIcon,
  CalendarIcon,
  CrownIcon,
  UsersIcon,
} from "@/components/ChessIcons";
import { LocalDateTime } from "@/components/LocalDateTime";
import {
  DuelStatusBadge,
  LeagueStatusBadge,
  TournamentStatusBadge,
} from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

interface TournamentCardItem {
  id: string;
  name: string;
  status: string;
  playerCount: number;
  registeredCount: number;
  isPaused: boolean;
  startsAt: Date | null;
  createdAt: Date;
}

interface LeagueCardSummary {
  id: string;
  name: string;
  status: string;
  maxPlayers: number;
  startsAt: Date;
}

interface DuelCardSummary {
  id: string;
  title: string;
  status: string;
  kingDisplayName: string;
  challengerDisplayName: string;
}

async function loadHomeData(): Promise<{
  configured: boolean;
  error: string | null;
  items: TournamentCardItem[];
  champion: Awaited<ReturnType<typeof getCurrentReigningKing>>;
  featuredLeague: LeagueCardSummary | null;
  featuredDuel: DuelCardSummary | null;
}> {
  if (!isDatabaseConfigured()) {
    return {
      configured: false,
      error: null,
      items: [],
      champion: null,
      featuredLeague: null,
      featuredDuel: null,
    };
  }

  try {
    const db = getDb();
    if (!db) {
      return {
        configured: false,
        error: null,
        items: [],
        champion: null,
        featuredLeague: null,
        featuredDuel: null,
      };
    }

    const [rows, playerCounts, leagues, duels, champion] = await Promise.all([
      db
        .select({
          id: tournaments.id,
          name: tournaments.name,
          status: tournaments.status,
          playerCount: tournaments.playerCount,
          startsAt: tournaments.startsAt,
          createdAt: tournaments.createdAt,
        })
        .from(tournaments)
        .orderBy(desc(tournaments.createdAt)),
      db
        .select({
          tournamentId: players.tournamentId,
          count: sql<number>`count(*)::int`,
        })
        .from(players)
        .groupBy(players.tournamentId),
      db
        .select({
          id: challengerLeagues.id,
          name: challengerLeagues.name,
          status: challengerLeagues.status,
          maxPlayers: challengerLeagues.maxPlayers,
          startsAt: challengerLeagues.startsAt,
        })
        .from(challengerLeagues)
        .orderBy(desc(challengerLeagues.createdAt))
        .limit(5),
      db
        .select({
          id: throneDuels.id,
          title: throneDuels.title,
          status: throneDuels.status,
          kingDisplayName: throneDuels.kingDisplayName,
          challengerDisplayName: throneDuels.challengerDisplayName,
        })
        .from(throneDuels)
        .orderBy(desc(throneDuels.createdAt))
        .limit(5),
      getCurrentReigningKing(),
    ]);

    const countByTournament = new Map(
      playerCounts.map((r) => [r.tournamentId, Number(r.count) || 0])
    );

    const pausedIds = await getPausedTournamentIds(rows.map((r) => r.id));

    const items: TournamentCardItem[] = rows.map((row) => ({
      ...row,
      registeredCount: countByTournament.get(row.id) ?? 0,
      isPaused: pausedIds.has(row.id),
    }));

    const featuredLeague =
      leagues.find((l) => l.status === "en_cours") ??
      leagues.find((l) => l.status === "inscriptions") ??
      leagues[0] ??
      null;

    const featuredDuel =
      duels.find((d) => d.status === "en_cours") ??
      duels.find((d) => d.status === "en_attente") ??
      duels[0] ??
      null;

    return {
      configured: true,
      error: null,
      items,
      champion,
      featuredLeague,
      featuredDuel,
    };
  } catch {
    return {
      configured: true,
      error:
        "Connexion à la base de données impossible pour le moment. Vérifiez que DATABASE_URL est valide.",
      items: [],
      champion: null,
      featuredLeague: null,
      featuredDuel: null,
    };
  }
}

export default async function HomePage() {
  const {
    configured,
    error,
    items,
    champion,
    featuredLeague,
    featuredDuel,
  } = await loadHomeData();

  // Tournoi mis en avant : en cours prioritaire, sinon à venir, sinon le plus récent.
  const featured =
    items.find((t) => t.status === "poules" || t.status === "phase_finale") ??
    items.find((t) => t.status === "inscriptions") ??
    items[0] ??
    null;

  return (
    <div className="space-y-12">
      {/* Bandeau d'introduction */}
      <section className="relative overflow-hidden rounded-2xl border border-line bg-card chess-grid-subtle px-6 py-10 sm:px-10 sm:py-14 lg:px-12 shadow-sm animate-reveal">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-gold/10 blur-3xl"
        />

        <div className="relative grid gap-8 lg:grid-cols-[1.35fr_0.9fr] lg:items-center">
          <div className="space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-gold-border bg-gold-soft px-3 py-1 text-xs font-medium text-gold">
              <CrownIcon className="h-3.5 w-3.5" />
              <span>Compétition officielle · Club d&apos;échecs d&apos;Epac</span>
            </div>

            <div className="space-y-3">
              <h1 className="font-display text-4xl font-semibold tracking-tight text-ink sm:text-5xl lg:text-6xl">
                Tournoi du Roi
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-ink-secondary sm:text-lg">
                Poules, élimination directe et parties arbitrées sur Lichess.
                Suivez les classements et l&apos;arbre en direct.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {featured ? (
                <Link
                  href={`/t/${featured.id}`}
                  className="tdr-btn-primary px-5 py-2.5 text-sm"
                >
                  <span>
                    {featured.status === "termine"
                      ? "Voir le champion"
                      : featured.status === "inscriptions"
                        ? "Accéder au tournoi"
                        : "Suivre le tournoi en cours"}
                  </span>
                  <ArrowRightIcon className="h-4 w-4" />
                </Link>
              ) : null}

              <Link
                href="/roi-du-mois"
                className="tdr-btn-secondary px-5 py-2.5 text-sm"
              >
                <CrownIcon className="h-4 w-4 text-gold" />
                <span>Le Roi du Mois</span>
              </Link>
            </div>
          </div>

          {/* Encart synthétique : tournoi actuel ou champion */}
          {featured ? (
            <div className="rounded-xl border border-line bg-page/95 p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-muted">
                  Édition à la une
                </span>
                <TournamentStatusBadge
                  status={featured.status}
                  paused={featured.isPaused}
                  compact
                />
              </div>

              <div className="space-y-1.5">
                <h2 className="font-display text-2xl font-semibold text-ink leading-tight">
                  {featured.name}
                </h2>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-ink-secondary">
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <UsersIcon className="h-3.5 w-3.5 text-ink-muted" />
                    {featured.registeredCount} / {featured.playerCount} joueurs
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarIcon className="h-3.5 w-3.5 text-ink-muted" />
                    <LocalDateTime
                      iso={(featured.startsAt ?? featured.createdAt).toISOString()}
                    />
                  </span>
                </div>
              </div>

              {featured.status === "inscriptions" &&
              featured.registeredCount < featured.playerCount ? (
                <div className="space-y-2 pt-1">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface">
                    <div
                      className="h-full rounded-full bg-gold transition-all duration-300"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (featured.registeredCount /
                              Math.max(1, featured.playerCount)) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                  <p className="text-xs text-ink-muted tabular-nums">
                    {featured.playerCount - featured.registeredCount} place(s)
                    restante(s)
                  </p>
                </div>
              ) : null}

              <Link
                href={`/t/${featured.id}`}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-gold hover:text-gold-hover transition-colors"
              >
                <span>Consulter le tournoi</span>
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : null}
        </div>
      </section>

      {/* Champion actuel s'il existe */}
      {champion ? (
        <section className="animate-reveal-delay-1">
          <Link
            href="/roi-du-mois"
            className="tdr-card-interactive group flex flex-col gap-4 border-gold-border/70 bg-gradient-to-r from-card via-card to-gold-soft/40 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"
          >
            <div className="flex items-center gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-gold-border bg-gold-soft text-gold">
                <CrownIcon className="h-6 w-6" />
              </span>
              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
                  Roi en titre
                  {champion.defensesCount > 0
                    ? ` · ${champion.defensesCount} défense${
                        champion.defensesCount > 1 ? "s" : ""
                      }`
                    : ""}
                </p>
                <p className="font-display text-2xl font-semibold text-ink sm:text-3xl">
                  {champion.displayName}
                </p>
                <p className="text-xs text-ink-secondary">
                  {champion.originName} ·{" "}
                  <span className="text-ink-muted">
                    @{champion.lichessUsernameDisplay}
                  </span>
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-gold transition-transform group-hover:translate-x-0.5">
              <span>Voir le palmarès</span>
              <ArrowRightIcon className="h-4 w-4" />
            </span>
          </Link>
        </section>
      ) : null}

      {/* Accès Ligue des Challengers & Duels pour le Trône */}
      {featuredLeague || featuredDuel ? (
        <section className="grid gap-4 md:grid-cols-2 animate-reveal-delay-1">
          {featuredLeague ? (
            <Link
              href={`/ligue/${featuredLeague.id}`}
              className="tdr-card-interactive group flex flex-col justify-between gap-4 p-5"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gold">
                    Ligue des Challengers
                  </span>
                  <LeagueStatusBadge status={featuredLeague.status} />
                </div>
                <h3 className="font-display text-2xl font-semibold text-ink group-hover:text-gold transition-colors">
                  {featuredLeague.name}
                </h3>
                <p className="text-xs text-ink-secondary">
                  Aller-retour mensuel · Début :{" "}
                  <LocalDateTime iso={featuredLeague.startsAt.toISOString()} />
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-gold">
                <span>Voir la ligue</span>
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </span>
            </Link>
          ) : null}

          {featuredDuel ? (
            <Link
              href={`/duels/${featuredDuel.id}`}
              className="tdr-card-interactive group flex flex-col justify-between gap-4 p-5"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gold">
                    Duel pour le Trône
                  </span>
                  <DuelStatusBadge status={featuredDuel.status} />
                </div>
                <h3 className="font-display text-2xl font-semibold text-ink group-hover:text-gold transition-colors">
                  {featuredDuel.title}
                </h3>
                <p className="text-xs text-ink-secondary">
                  {featuredDuel.kingDisplayName} (Roi) vs{" "}
                  {featuredDuel.challengerDisplayName} (Challenger)
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-gold">
                <span>Suivre le Duel (6 parties + Armageddon)</span>
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </span>
            </Link>
          ) : null}
        </section>
      ) : null}

      {/* Liste des tournois */}
      <section className="space-y-6 animate-reveal-delay-2">
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-line pb-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              Tournois
            </h2>
            <p className="text-sm text-ink-secondary">
              Retrouvez les éditions à venir, en cours et terminées.
            </p>
          </div>
          {items.length > 0 ? (
            <span className="text-xs text-ink-muted tabular-nums">
              {items.length} édition{items.length > 1 ? "s" : ""}
            </span>
          ) : null}
        </div>

        {!configured ? (
          <div className="tdr-card p-6 space-y-2">
            <h3 className="text-sm font-semibold text-ink">
              Initialisation en attente
            </h3>
            <p className="text-sm text-ink-secondary leading-relaxed">
              La base de données PostgreSQL n&apos;est pas encore raccordée à
              cet environnement. Configurez{" "}
              <code className="rounded border border-line bg-surface px-1.5 py-0.5 text-xs text-ink">
                DATABASE_URL
              </code>{" "}
              pour afficher les tournois.
            </p>
          </div>
        ) : error ? (
          <div className="tdr-card border-loss-border p-6 space-y-2">
            <h3 className="text-sm font-semibold text-loss">
              Base de données indisponible
            </h3>
            <p className="text-sm text-ink-secondary">{error}</p>
          </div>
        ) : items.length === 0 ? (
          <div className="tdr-card p-10 text-center space-y-3">
            <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-ink-muted">
              <CrownIcon className="h-5 w-5" />
            </span>
            <p className="text-sm font-medium text-ink">
              Aucun tournoi enregistré pour le moment.
            </p>
            <p className="text-sm text-ink-secondary">
              Les prochaines éditions créées par l&apos;organisateur
              apparaîtront ici.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {items.map((tournament) => (
              <Link
                key={tournament.id}
                href={`/t/${tournament.id}`}
                className="tdr-card-interactive group flex flex-col justify-between gap-5 p-6"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-2xl font-semibold text-ink leading-snug group-hover:text-gold transition-colors">
                      {tournament.name}
                    </h3>
                    <TournamentStatusBadge
                      status={tournament.status}
                      paused={tournament.isPaused}
                      compact
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-secondary">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <UsersIcon className="h-3.5 w-3.5 text-ink-muted" />
                      {tournament.registeredCount} / {tournament.playerCount}{" "}
                      participants
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarIcon className="h-3.5 w-3.5 text-ink-muted" />
                      <LocalDateTime
                        iso={(
                          tournament.startsAt ?? tournament.createdAt
                        ).toISOString()}
                      />
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-line pt-4 text-sm font-medium text-ink-secondary group-hover:text-gold transition-colors">
                  <span>
                    {tournament.status === "termine"
                      ? "Voir le champion et les résultats"
                      : "Consulter le tournoi"}
                  </span>
                  <ArrowRightIcon className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
