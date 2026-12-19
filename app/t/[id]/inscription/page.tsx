import Link from "next/link";
import { notFound } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { players, tournaments } from "@/db/schema";
import { RegistrationForm } from "@/components/RegistrationForm";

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

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(players)
    .where(eq(players.tournamentId, id));

  const registeredCount = countRow?.count ?? 0;
  const isOpen = tournament.status === "inscriptions";
  const isFull = registeredCount >= tournament.playerCount;

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div className="space-y-2 border-b border-line pb-5">
        <Link
          href={`/t/${tournament.id}`}
          className="text-xs font-medium text-ink-secondary hover:text-ink"
        >
          ← Retour au tournoi
        </Link>
        <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
          Inscription
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          {tournament.name}
        </h1>
        <p className="text-sm text-ink-secondary tabular-nums">
          {registeredCount} / {tournament.playerCount} inscrits
        </p>
      </div>

      {!isOpen ? (
        <section className="rounded-lg border border-line bg-surface p-6 text-sm text-ink-secondary">
          Les inscriptions pour ce tournoi sont fermées.
        </section>
      ) : isFull ? (
        <section className="rounded-lg border border-line bg-surface p-6 text-sm text-ink-secondary">
          Ce tournoi est complet ({tournament.playerCount} joueurs inscrits).
        </section>
      ) : (
        <RegistrationForm
          tournamentId={tournament.id}
          tournamentName={tournament.name}
        />
      )}
    </div>
  );
}
