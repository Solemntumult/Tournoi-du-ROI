import Link from "next/link";
import { isDatabaseConfigured } from "@/db";
import { loadThroneState } from "@/lib/throne";
import {
  ArrowRightIcon,
  CalendarIcon,
  CrownIcon,
} from "@/components/ChessIcons";
import { LocalDateTime } from "@/components/LocalDateTime";

export const dynamic = "force-dynamic";

export default async function RoiDuMoisPage() {
  const configured = isDatabaseConfigured();
  let error: string | null = null;
  let throne: Awaited<ReturnType<typeof loadThroneState>> = {
    currentKing: null,
    history: [],
  };

  if (configured) {
    try {
      throne = await loadThroneState();
    } catch {
      error = "Impossible de charger le palmarès pour le moment.";
    }
  }

  const { currentKing, history } = throne;
  const [latestEvent, ...archives] = history;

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
          Honneur aux détenteurs de la couronne du Club d&apos;échecs d&apos;Epac
          — vainqueurs du Tournoi du Roi et des Duels pour le Trône.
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
      ) : !currentKing ? (
        <section className="tdr-card p-12 text-center space-y-4 animate-reveal-delay-1">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-gold-border bg-gold-soft text-gold">
            <CrownIcon className="h-7 w-7" />
          </span>
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl font-semibold text-ink">
              Le trône attend son premier Roi
            </h2>
            <p className="mx-auto max-w-md text-sm text-ink-secondary">
              Dès qu&apos;un Tournoi du Roi ou un Duel pour le Trône sera
              terminé, son champion sera couronné ici.
            </p>
          </div>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <Link href="/" className="tdr-btn-secondary px-4 py-2 text-sm">
              <span>Voir les tournois</span>
              <ArrowRightIcon className="h-4 w-4" />
            </Link>
            <Link href="/ligue" className="tdr-btn-secondary px-4 py-2 text-sm">
              <span>Ligue des Challengers</span>
            </Link>
          </div>
        </section>
      ) : (
        <>
          {/* Roi actuel sur le trône */}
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
                      Roi en titre
                      {currentKing.defensesCount > 0
                        ? ` · ${currentKing.defensesCount} défense${
                            currentKing.defensesCount > 1 ? "s" : ""
                          } réussie${currentKing.defensesCount > 1 ? "s" : ""}`
                        : ""}
                    </p>
                    <p className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                      <CalendarIcon className="h-3.5 w-3.5" />
                      Couronné le{" "}
                      <LocalDateTime iso={currentKing.crownedAt.toISOString()} />
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <h2 className="font-display text-4xl font-semibold tracking-tight text-ink sm:text-6xl">
                    {currentKing.displayName}
                  </h2>
                  <p className="text-sm text-ink-secondary sm:text-base">
                    <a
                      href={`https://lichess.org/@/${encodeURIComponent(currentKing.lichessUsernameDisplay)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-gold hover:underline"
                    >
                      @{currentKing.lichessUsernameDisplay}
                    </a>{" "}
                    · {currentKing.originName}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Link
                    href={
                      currentKing.originType === "duel"
                        ? `/duels/${currentKing.originId}`
                        : `/t/${currentKing.originId}?details=1`
                    }
                    className="tdr-btn-primary px-5 py-2.5 text-sm"
                  >
                    <span>
                      {currentKing.originType === "duel"
                        ? "Voir le Duel"
                        : "Voir le tournoi"}
                    </span>
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/ligue"
                    className="tdr-btn-secondary px-5 py-2.5 text-sm"
                  >
                    Ligue des Challengers
                  </Link>
                </div>
              </div>

              {latestEvent &&
              (latestEvent.opponentDisplayName || latestEvent.scoreLabel) ? (
                <div className="rounded-xl border border-line bg-card/90 p-6 space-y-3 min-w-[240px] shadow-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">
                    Dernier sacre
                  </p>
                  <p className="text-xs font-medium text-gold">
                    {latestEvent.outcomeLabel}
                  </p>
                  {latestEvent.scoreLabel ? (
                    <p className="font-display text-3xl font-semibold text-gold tabular-nums">
                      {latestEvent.scoreLabel}
                    </p>
                  ) : null}
                  {latestEvent.opponentDisplayName ? (
                    <p className="text-sm text-ink-secondary">
                      Face à{" "}
                      <span className="font-medium text-ink">
                        {latestEvent.opponentDisplayName}
                      </span>
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </section>

          {/* Historique chronologique des sacres et défenses */}
          {archives.length > 0 ? (
            <section className="space-y-5 animate-reveal-delay-2">
              <div className="flex items-end justify-between border-b border-line pb-3">
                <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
                  Historique du Trône
                </h2>
                <span className="text-xs text-ink-muted tabular-nums">
                  {archives.length} archive{archives.length > 1 ? "s" : ""}
                </span>
              </div>

              <div className="divide-y divide-line tdr-card overflow-hidden">
                {archives.map((entry) => (
                  <Link
                    key={`${entry.eventType}-${entry.eventId}`}
                    href={entry.eventUrl}
                    className="group flex flex-col gap-3 px-5 py-4 hover:bg-card-hover/70 transition-colors sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-display text-2xl font-semibold text-ink group-hover:text-gold transition-colors">
                          {entry.kingDisplayName}
                        </span>
                        <span className="text-xs text-ink-muted">
                          @{entry.kingLichessDisplay}
                        </span>
                        <span className="rounded border border-gold-border bg-gold-soft px-2 py-0.5 text-[10px] font-semibold text-gold">
                          {entry.outcomeLabel}
                        </span>
                      </div>
                      <p className="text-xs text-ink-secondary">
                        {entry.eventName}
                        {entry.opponentDisplayName
                          ? ` · vs ${entry.opponentDisplayName}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      {entry.scoreLabel ? (
                        <span className="rounded border border-gold-border bg-gold-soft px-2.5 py-1 font-semibold text-gold tabular-nums">
                          {entry.scoreLabel}
                        </span>
                      ) : null}
                      <span className="text-ink-muted">
                        <LocalDateTime iso={entry.crownedAt.toISOString()} />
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
