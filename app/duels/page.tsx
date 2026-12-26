import Link from "next/link";
import { desc } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/db";
import { throneDuels } from "@/db/schema";
import { getPausedDuelIds } from "@/lib/duel-sync";
import { formatLeagueClock } from "@/lib/league-schedule";
import { getCurrentReigningKing } from "@/lib/throne";
import {
  ArrowRightIcon,
  CalendarIcon,
  CrownIcon,
} from "@/components/ChessIcons";
import { LocalDateTime } from "@/components/LocalDateTime";
import { DuelStatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

export default async function DuelsListPage() {
  const configured = isDatabaseConfigured();
  const db = configured ? getDb() : null;

  const [duels, reigningKing] = db
    ? await Promise.all([
        db.select().from(throneDuels).orderBy(desc(throneDuels.createdAt)),
        getCurrentReigningKing(),
      ])
    : [[], null];

  const pausedIds = db
    ? await getPausedDuelIds(duels.map((d) => d.id))
    : new Set<string>();

  return (
    <div className="space-y-10">
      <section className="space-y-4 border-b border-line pb-7 animate-reveal">
        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-gold">
          <CrownIcon className="h-4 w-4" />
          <span>Grande Finale · 6 parties + Armageddon</span>
        </p>
        <h1 className="font-display text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
          Duels pour le Trône
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary sm:text-base">
          Le vainqueur de la Ligue des Challengers affronte le Roi en titre en
          6 parties (arrêt anticipé à 3,5 pts) suivies d&apos;un Armageddon en
          cas d&apos;égalité 3 – 3.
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
                Roi actuellement sur le trône
              </p>
              <p className="font-display text-2xl font-semibold text-ink">
                {reigningKing.displayName}{" "}
                <span className="font-sans text-sm font-normal text-ink-muted">
                  (@{reigningKing.lichessUsernameDisplay})
                  {reigningKing.defensesCount > 0
                    ? ` · ${reigningKing.defensesCount} défense(s)`
                    : ""}
                </span>
              </p>
            </div>
          </div>
          <Link href="/roi-du-mois" className="tdr-btn-secondary px-4 py-2 text-xs">
            <span>Palmarès officiel</span>
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </Link>
        </section>
      ) : null}

      {!configured ? (
        <div className="tdr-card p-6 text-sm text-ink-secondary">
          Base de données non configurée.
        </div>
      ) : duels.length === 0 ? (
        <div className="tdr-card p-10 text-center space-y-3">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-ink-muted">
            <CrownIcon className="h-5 w-5" />
          </span>
          <p className="text-sm font-medium text-ink">
            Aucun Duel pour le Trône programmé pour le moment.
          </p>
          <p className="text-xs text-ink-secondary">
            Un duel est généré automatiquement à la fin de chaque Ligue des
            Challengers (ou manuellement depuis l&apos;administration).
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 animate-reveal-delay-1">
          {duels.map((duel) => {
            const isPaused = pausedIds.has(duel.id);
            return (
              <Link
                key={duel.id}
                href={`/duels/${duel.id}`}
                className="tdr-card-interactive group flex flex-col justify-between gap-5 p-6"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-display text-2xl font-semibold text-ink leading-snug group-hover:text-gold transition-colors">
                      {duel.title}
                    </h2>
                    <DuelStatusBadge status={duel.status} paused={isPaused} />
                  </div>

                  <p className="text-sm font-medium text-ink">
                    <span className="text-gold">{duel.kingDisplayName}</span>{" "}
                    <span className="text-xs font-normal text-ink-muted">
                      (Roi)
                    </span>{" "}
                    <span className="mx-1.5 text-xs text-ink-muted">vs</span>{" "}
                    <span>{duel.challengerDisplayName}</span>{" "}
                    <span className="text-xs font-normal text-ink-muted">
                      (Challenger)
                    </span>
                  </p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-secondary">
                    <span className="tabular-nums">
                      Cadence{" "}
                      {formatLeagueClock(
                        duel.clockLimitSeconds,
                        duel.clockIncrementSeconds
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarIcon className="h-3.5 w-3.5 text-ink-muted" />
                      <LocalDateTime
                        iso={(duel.scheduledAt ?? duel.createdAt).toISOString()}
                      />
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-line pt-4 text-sm font-medium text-ink-secondary group-hover:text-gold transition-colors">
                  <span>
                    {duel.status === "termine" && duel.winnerDisplayName
                      ? `Vainqueur : ${duel.winnerDisplayName}`
                      : "Suivre le Duel en direct"}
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
