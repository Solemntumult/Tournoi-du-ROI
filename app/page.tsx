import Link from "next/link";
import { desc } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/db";
import { tournaments } from "@/db/schema";
import { LocalDateTime } from "@/components/LocalDateTime";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<string, string> = {
  inscriptions: "Inscriptions ouvertes",
  poules: "Phase de poules",
  phase_finale: "Phase finale",
  termine: "Terminé",
};

interface TournamentRow {
  id: string;
  name: string;
  status: string;
  playerCount: number;
  groupCount: number;
  qualifiersPerGroup: number;
  clockLimitSeconds: number;
  clockIncrementSeconds: number;
  startsAt: Date | null;
}

async function loadTournaments(): Promise<{
  configured: boolean;
  error: string | null;
  items: TournamentRow[];
}> {
  if (!isDatabaseConfigured()) {
    return { configured: false, error: null, items: [] };
  }

  try {
    const db = getDb();
    if (!db) {
      return { configured: false, error: null, items: [] };
    }
    const items = await db
      .select({
        id: tournaments.id,
        name: tournaments.name,
        status: tournaments.status,
        playerCount: tournaments.playerCount,
        groupCount: tournaments.groupCount,
        qualifiersPerGroup: tournaments.qualifiersPerGroup,
        clockLimitSeconds: tournaments.clockLimitSeconds,
        clockIncrementSeconds: tournaments.clockIncrementSeconds,
        startsAt: tournaments.startsAt,
      })
      .from(tournaments)
      .orderBy(desc(tournaments.createdAt));

    return { configured: true, error: null, items };
  } catch {
    return {
      configured: true,
      error:
        "Connexion à la base de données impossible pour le moment. Vérifiez que les tables sont créées et que DATABASE_URL est valide.",
      items: [],
    };
  }
}

function formatClock(limitSeconds: number, incrementSeconds: number): string {
  const minutes = Math.floor(limitSeconds / 60);
  return `${minutes}+${incrementSeconds}`;
}

export default async function HomePage() {
  const { configured, error, items } = await loadTournaments();

  return (
    <div className="space-y-8">
      <section className="space-y-3 border-b border-line pb-8">
        <h1 className="text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
          Tournoi du Roi
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary sm:text-base">
          Gestion automatisée des inscriptions, des poules, des appariements et
          de la phase finale. Les parties se disputent sur Lichess et les
          résultats sont relevés automatiquement.
        </p>
      </section>

      {!configured ? (
        <section className="rounded-lg border border-line bg-surface p-6 space-y-2">
          <h2 className="text-sm font-semibold text-ink">
            Initialisation en attente
          </h2>
          <p className="text-sm text-ink-secondary leading-relaxed">
            La base de données PostgreSQL n&apos;est pas encore raccordée à cet
            environnement. Configurez la variable{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-ink">
              DATABASE_URL
            </code>{" "}
            et appliquez le schéma Drizzle pour afficher les tournois.
          </p>
        </section>
      ) : error ? (
        <section className="rounded-lg border border-line-strong bg-surface p-6 space-y-2">
          <h2 className="text-sm font-semibold text-ink">
            Base de données indisponible
          </h2>
          <p className="text-sm text-ink-secondary">{error}</p>
        </section>
      ) : items.length === 0 ? (
        <section className="rounded-lg border border-line bg-surface p-8 text-center space-y-3">
          <p className="text-sm font-medium text-ink">
            Aucun tournoi enregistré pour le moment.
          </p>
          <p className="text-sm text-ink-secondary">
            Les prochains tournois créés par l&apos;organisateur apparaîtront
            ici.
          </p>
        </section>
      ) : (
        <section className="divide-y divide-line rounded-lg border border-line bg-surface">
          {items.map((tournament) => (
            <Link
              key={tournament.id}
              href={`/t/${tournament.id}`}
              className="flex flex-col gap-2 px-5 py-4 hover:bg-muted/60 transition-colors sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <h2 className="text-base font-medium text-ink">
                  {tournament.name}
                </h2>
                <p className="text-xs text-ink-secondary tabular-nums">
                  {tournament.playerCount} joueurs · {tournament.groupCount}{" "}
                  poules · {tournament.qualifiersPerGroup} qualifiés par poule ·
                  Cadence{" "}
                  {formatClock(
                    tournament.clockLimitSeconds,
                    tournament.clockIncrementSeconds
                  )}
                </p>
                {tournament.startsAt && tournament.status === "inscriptions" ? (
                  <p className="text-xs text-ink-muted">
                    Début prévu :{" "}
                    <LocalDateTime iso={tournament.startsAt.toISOString()} />
                  </p>
                ) : null}
              </div>
              <span className="inline-flex w-fit items-center rounded border border-line bg-page px-2.5 py-1 text-xs font-medium text-ink-secondary">
                {STATUS_LABELS[tournament.status] ?? tournament.status}
              </span>
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
