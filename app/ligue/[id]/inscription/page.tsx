import Link from "next/link";
import { notFound } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { challengerLeagues, challengerPlayers } from "@/db/schema";
import {
  getCurrentReigningKing,
  getSampleNonKingPlayer,
} from "@/lib/throne";
import { LeagueRegistrationForm } from "@/components/LeagueRegistrationForm";
import { LocalDateTime } from "@/components/LocalDateTime";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

async function loadRegistrationContext(id: string) {
  const db = getDb();
  if (!db) return null;

  const [league] = await db
    .select()
    .from(challengerLeagues)
    .where(eq(challengerLeagues.id, id))
    .limit(1);

  if (!league) return null;

  const [[countRow], reigningKing] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(challengerPlayers)
      .where(eq(challengerPlayers.leagueId, id)),
    getCurrentReigningKing(),
  ]);

  const registeredCount = countRow?.count ?? 0;
  const nowMs = Date.now();

  const reigningKingUsername =
    reigningKing?.lichessUsernameDisplay ??
    league.reigningKingUsername ??
    null;
  const samplePlayer = await getSampleNonKingPlayer(
    reigningKing?.lichessUsername ?? league.reigningKingUsername ?? null
  );

  return {
    league,
    registeredCount,
    isOpen:
      league.status === "inscriptions" &&
      league.registrationClosesAt.getTime() > nowMs,
    reigningKingUsername,
    samplePlayer,
  };
}

export default async function LeagueRegistrationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    notFound();
  }

  const ctx = await loadRegistrationContext(id);
  if (!ctx) {
    notFound();
  }

  const {
    league,
    registeredCount,
    isOpen,
    reigningKingUsername,
    samplePlayer,
  } = ctx;

  return (
    <div className="mx-auto max-w-lg space-y-6 animate-reveal">
      <div className="space-y-2.5 border-b border-line pb-5">
        <Link
          href={`/ligue/${league.id}`}
          className="text-xs font-medium text-ink-secondary hover:text-gold transition-colors"
        >
          ← Retour à la ligue
        </Link>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">
          Inscription · Ligue des Challengers
        </p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-5xl">
          {league.name}
        </h1>
        <p className="text-sm text-ink-secondary tabular-nums">
          {registeredCount} inscrit{registeredCount > 1 ? "s" : ""} · Clôture :{" "}
          <LocalDateTime iso={league.registrationClosesAt.toISOString()} />
        </p>
      </div>

      {!isOpen ? (
        <section className="tdr-card p-6 space-y-4 text-sm text-ink-secondary">
          <p>Les inscriptions pour cette ligue sont fermées.</p>
          <Link
            href={`/ligue/${league.id}`}
            className="tdr-btn-primary w-fit px-4 py-2 text-sm"
          >
            Voir le classement et le calendrier
          </Link>
        </section>
      ) : (
        <LeagueRegistrationForm
          leagueId={league.id}
          leagueName={league.name}
          reigningKingUsername={reigningKingUsername}
          samplePlayer={samplePlayer}
        />
      )}
    </div>
  );
}
