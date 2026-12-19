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
  manual_override: "Correction manuelle d'une partie",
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
    <div className="space-y-8">
      <section className="space-y-2 border-b border-line pb-5">
        <Link
          href="/admin"
          className="text-xs font-medium text-ink-secondary hover:text-ink"
        >
          ← Retour à l&apos;administration
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          {tournament.name}
        </h1>
        <p className="text-sm text-ink-secondary">
          {TOURNAMENT_STATUS_LABELS[tournament.status] ?? tournament.status} ·
          Corrections manuelles et journal d&apos;audit
        </p>
      </section>

      <section className="space-y-3">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-ink">
            Corrections manuelles
          </h2>
          <p className="text-xs text-ink-secondary">
            À utiliser uniquement en cas de forfait, problème technique ou
            décision arbitrale. Chaque modification est inscrite dans le journal
            d&apos;audit ci-dessous.
          </p>
        </div>

        {gameRows.length === 0 ? (
          <div className="rounded-lg border border-line bg-surface p-6 text-sm text-ink-secondary">
            Aucune partie créée pour ce tournoi.
          </div>
        ) : (
          <div className="rounded-lg border border-line bg-surface overflow-hidden">
            {gameRows.map((row) => (
              <AdminGameOverrideRow key={row.gameId} row={row} />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">
          Journal d&apos;audit
        </h2>
        {logs.length === 0 ? (
          <div className="rounded-lg border border-line bg-surface p-6 text-sm text-ink-secondary">
            Aucune entrée enregistrée.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-line bg-page text-xs font-medium text-ink-secondary">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Motif / Détail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {logs.map((entry) => (
                  <tr key={entry.id}>
                    <td className="px-4 py-2.5 whitespace-nowrap tabular-nums text-ink-secondary">
                      {entry.createdAt.toLocaleString("fr-FR")}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-ink">
                      {ACTION_LABELS[entry.action] ?? entry.action}
                    </td>
                    <td className="px-4 py-2.5 text-ink-secondary">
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
        )}
      </section>
    </div>
  );
}
