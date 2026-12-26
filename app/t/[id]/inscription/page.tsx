import Link from "next/link";
import { notFound } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { players, tournaments } from "@/db/schema";
import { RegistrationForm } from "@/components/RegistrationForm";
import { AutoSync } from "@/components/AutoSync";
import { LocalDateTime } from "@/components/LocalDateTime";
import { getSampleNonKingPlayer } from "@/lib/throne";
import { isScheduledInFuture } from "@/lib/tournament-rules";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export default async function RegistrationPage({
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

  const [[countRow], samplePlayer] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(players)
      .where(eq(players.tournamentId, id)),
    getSampleNonKingPlayer(),
  ]);

  const registeredCount = countRow?.count ?? 0;
  const isOpen = tournament.status === "inscriptions";
  const isFull = registeredCount >= tournament.playerCount;
  const startsAtIso = tournament.startsAt
    ? tournament.startsAt.toISOString()
    : null;
  const isScheduledFuture = isScheduledInFuture(tournament.startsAt);

  return (
    <div className="mx-auto max-w-lg space-y-6 animate-reveal">
      <div className="space-y-2.5 border-b border-line pb-5">
        <Link
          href={`/t/${tournament.id}`}
          className="text-xs font-medium text-ink-secondary hover:text-gold transition-colors"
        >
          ← Retour au tournoi
        </Link>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">
          Inscription
        </p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-5xl">
          {tournament.name}
        </h1>
        <p className="text-sm text-ink-secondary tabular-nums">
          {registeredCount} / {tournament.playerCount} inscrits
        </p>
        {startsAtIso && isOpen ? (
          <p className="text-sm font-medium text-gold">
            Début prévu : <LocalDateTime iso={startsAtIso} />
          </p>
        ) : null}
      </div>

      {!isOpen ? (
        <section className="tdr-card p-6 space-y-4 text-sm text-ink-secondary">
          <p>Les inscriptions pour ce tournoi sont fermées.</p>
          <div className="flex flex-wrap gap-3">
            <Link
              href={`/t/${tournament.id}`}
              className="tdr-btn-primary px-4 py-2 text-sm"
            >
              Voir les poules et le classement
            </Link>
            <Link
              href={`/t/${tournament.id}/matchs`}
              className="tdr-btn-secondary px-4 py-2 text-sm"
            >
              Voir les matchs
            </Link>
          </div>
        </section>
      ) : isFull ? (
        <section className="tdr-card border-gold-border bg-gold-soft/40 p-6 space-y-4 text-sm text-ink">
          {!isScheduledFuture ? (
            <AutoSync tournamentId={tournament.id} enabled={true} />
          ) : null}
          {isScheduledFuture && startsAtIso ? (
            <p>
              Ce tournoi est complet ({tournament.playerCount} joueurs
              inscrits). Le tirage des poules et les matchs démarreront
              automatiquement le{" "}
              <strong className="text-gold">
                <LocalDateTime iso={startsAtIso} />
              </strong>
              .
            </p>
          ) : (
            <p>
              Ce tournoi est complet ({tournament.playerCount} joueurs
              inscrits). Le lancement automatique des poules et des premiers
              matchs (toutes poules) est en cours.
            </p>
          )}
          <Link
            href={`/t/${tournament.id}`}
            className="tdr-btn-primary w-fit px-4 py-2 text-sm"
          >
            Ouvrir la page du tournoi
          </Link>
        </section>
      ) : (
        <RegistrationForm
          tournamentId={tournament.id}
          tournamentName={tournament.name}
          samplePlayer={samplePlayer}
        />
      )}
    </div>
  );
}
