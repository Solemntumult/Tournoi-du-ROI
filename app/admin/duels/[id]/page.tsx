import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { desc, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { auditLogs } from "@/db/schema";
import { isAdminAuthenticated } from "@/lib/auth";
import { loadDuelOverview } from "@/lib/duel-data";
import { DUEL_STATUS_LABELS } from "@/lib/league-schedule";
import {
  AdminGenericOverrideRow,
  type GenericOverrideRow,
} from "@/components/AdminGenericOverrideRow";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export default async function AdminDuelDetailPage({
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
  if (!db) notFound();

  const overview = await loadDuelOverview(id);
  if (!overview) notFound();

  const logs = await db
    .select()
    .from(auditLogs)
    .where(
      sql`(${auditLogs.entityId} = ${id} OR ${auditLogs.details}->>'duelId' = ${id})`
    )
    .orderBy(desc(auditLogs.createdAt))
    .limit(80);

  const { duel, games } = overview;

  const rows: GenericOverrideRow[] = games.map((g) => ({
    entityId: g.id,
    endpoint: `/api/admin/duels/games/${g.id}/override`,
    label: g.isArmageddon ? "Armageddon" : `Partie ${g.gameNumber} / 6`,
    whiteName:
      g.whiteSide === "king" ? duel.kingDisplayName : duel.challengerDisplayName,
    blackName:
      g.blackSide === "king" ? duel.kingDisplayName : duel.challengerDisplayName,
    currentStatus: g.status,
    currentResult: g.result,
    isArmageddon: g.isArmageddon,
  }));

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
          {duel.title}
        </h1>
        <p className="tdr-desc">
          {DUEL_STATUS_LABELS[duel.status] ?? duel.status} ·{" "}
          {duel.kingDisplayName} (Roi) vs {duel.challengerDisplayName} (Challenger)
        </p>
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
          Corrections manuelles des parties
        </h2>
        {rows.length === 0 ? (
          <div className="tdr-card p-6 text-sm text-ink-secondary">
            Aucune partie créée pour ce duel.
          </div>
        ) : (
          <div className="tdr-card overflow-hidden">
            {rows.map((row) => (
              <AdminGenericOverrideRow key={row.entityId} row={row} />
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
                      <td className="font-medium text-ink">{entry.action}</td>
                      <td className="text-ink-secondary">
                        {entry.reason ?? "—"}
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
