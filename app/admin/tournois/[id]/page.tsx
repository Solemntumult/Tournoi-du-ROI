import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, desc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { auditLogs } from "@/db/schema";
import { isAdminAuthenticated } from "@/lib/auth";
import { PHASE_LABELS } from "@/lib/bracket";
import { loadTournamentOverview } from "@/lib/tournament-data";
import { TOURNAMENT_STATUS_LABELS } from "@/lib/tournament-rules";
import {
  AdminGameOverrideRow,
  type OverrideGameRow,
} from "@/components/AdminGameOverrideRow";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const ACTION_LABELS: Record<string, string> = {
  draw_groups: "Tirage des poules",
  start_knockout: "Lancement de la phase finale",
  pause_tournament: "Mise en pause du tournoi",
  resume_tournament: "Reprise du tournoi",
  auto_forfeit: "Forfait automatique (absence 1 min)",
  manual_override: "Correction manuelle d'une partie",
  manual_replay: "Relance d'un match déjà joué",
};

export default async function AdminTournamentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!(await isAdminAuthenticated())) {
    redirect("/admin");
  }

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    notFound();
  }

  const db = getDb();
  if (!db) {
    notFound();
  }

  const overview = await loadTournamentOverview(id);
  if (!overview) {
    notFound();
  }

  const logs = await db
    .select()
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.tournamentId, id),
        ne(auditLogs.action, "rate_limit_register")
      )
    )
    .orderBy(desc(auditLogs.createdAt));

  const { tournament, playerMap, groupMatches, knockoutMatches } = overview;

  const gameRows: OverrideGameRow[] = [
    ...knockoutMatches.flatMap((m) =>
      m.games.map((g) => ({
        gameId: g.id,
        label: `${PHASE_LABELS[m.phase] ?? m.phase} — ${
          g.isArmageddon ? "Armageddon" : `Partie ${g.gameNumber}`
        }`,
        whiteName: playerMap.get(g.whitePlayerId)?.displayName ?? "?",
        blackName: playerMap.get(g.blackPlayerId)?.displayName ?? "?",
        currentStatus: g.status,
        currentResult: g.result,
        isArmageddon: g.isArmageddon,
      }))
    ),
    ...groupMatches.flatMap((m) =>
      m.games.map((g) => ({
        gameId: g.id,
        label: `Poule — Match n°${m.round}`,
        whiteName: playerMap.get(g.whitePlayerId)?.displayName ?? "?",
        blackName: playerMap.get(g.blackPlayerId)?.displayName ?? "?",
        currentStatus: g.status,
        currentResult: g.result,
        isArmageddon: false,
      }))
    ),
  ];

  return (
    <div className="space-y-8 animate-reveal">
      <section className="space-y-2 border-b-2 border-line pb-5">
        <Link
          href="/admin"
          className="text-xs font-medium text-ink-secondary hover:text-gold transition-colors"
        >
          ← Retour à l&apos;administration
        </Link>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink leading-[1.18] sm:text-4xl">
          {tournament.name}
        </h1>
        <p className="tdr-desc">
          {TOURNAMENT_STATUS_LABELS[tournament.status] ?? tournament.status} ·
          Corrections manuelles et journal d&apos;audit
        </p>
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
          Corrections manuelles
        </h2>

        {gameRows.length === 0 ? (
          <div className="tdr-card p-6 text-sm text-ink-secondary">
            Aucune partie créée pour ce tournoi.
          </div>
        ) : (
          <div className="tdr-card overflow-hidden">
            {gameRows.map((row) => (
              <AdminGameOverrideRow key={row.gameId} row={row} />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
          Journal d&apos;audit
        </h2>
        {logs.length === 0 ? (
          <div className="tdr-card p-6 text-sm text-ink-secondary">
            Aucune entrée enregistrée.
          </div>
        ) : (
          <div className="tdr-table-wrap">
            <div className="overflow-x-auto tdr-scroll">
              <table className="tdr-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Action</th>
                    <th>Motif / Détail</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((entry) => (
                    <tr key={entry.id}>
                      <td className="whitespace-nowrap tabular-nums text-ink-secondary">
                        {entry.createdAt.toLocaleString("fr-FR")}
                      </td>
                      <td className="font-medium text-ink">
                        {ACTION_LABELS[entry.action] ?? entry.action}
                      </td>
                      <td className="text-ink-secondary">
                        {entry.reason ? (
                          <span>{entry.reason}</span>
                        ) : (
                          <span className="text-ink-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
