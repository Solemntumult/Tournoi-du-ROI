"use client";

import { useState } from "react";
import { ChevronDownIcon } from "@/components/ChessIcons";

export function RulesAccordion({
  clockLabel,
  armageddonLabel,
  rated,
  roundWindowHours,
  bracketSummary,
  groupBalanceWarning,
}: {
  clockLabel: string;
  armageddonLabel: string;
  rated: boolean;
  roundWindowHours: number;
  bracketSummary: string;
  groupBalanceWarning: string | null;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="tdr-card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-card-hover/60 transition-colors"
      >
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-ink">Règles du tournoi</h2>
          <p className="text-xs text-ink-muted">
            Cadence {clockLabel} · Barème 3 / 1 / 0 · Phase finale en 3 parties
          </p>
        </div>
        <ChevronDownIcon
          className={`h-4 w-4 shrink-0 text-ink-secondary transition-transform duration-200 ${
            open ? "rotate-180 text-gold" : ""
          }`}
        />
      </button>

      {open ? (
        <div className="border-t border-line bg-surface/60 px-5 py-5 text-sm animate-reveal">
          <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                Cadence
              </dt>
              <dd className="text-ink tabular-nums">
                {clockLabel} ({rated ? "parties classées" : "parties amicales"})
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                Barème de poule
              </dt>
              <dd className="text-ink tabular-nums">
                Victoire 3 pts · Nulle 1 pt · Défaite 0 pt
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                Départages
              </dt>
              <dd className="text-ink">
                Points, confrontation directe, nombre de victoires, décision
                organisateur
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                Qualification
              </dt>
              <dd className="text-ink">{bracketSummary}</dd>
            </div>

            <div className="space-y-1">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                Phase finale
              </dt>
              <dd className="text-ink">
                Séries en 3 parties (1 / 0,5 / 0) avec arrêt anticipé
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                Armageddon
              </dt>
              <dd className="text-ink tabular-nums">
                Blitz {armageddonLabel} — nulle vaut victoire pour les Noirs
              </dd>
            </div>

            <div className="space-y-1 sm:col-span-2 lg:col-span-3">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                Déroulement des poules et absences
              </dt>
              <dd className="text-ink tabular-nums">
                Tous les matchs n°1 (toutes poules confondues) sont lancés en
                même temps, puis tous les matchs n°2 dès la fin de la série
                précédente, et ainsi de suite. Chaque défi Lichess reste valide{" "}
                {roundWindowHours} heures. Si un joueur reste hors ligne sur
                Lichess pendant 5 minutes alors que son adversaire est en ligne,
                il est déclaré forfait automatiquement afin de ne pas bloquer le
                tournoi.
              </dd>
            </div>
          </dl>

          {groupBalanceWarning ? (
            <p className="mt-4 rounded-md border border-gold-border bg-gold-soft px-3.5 py-2.5 text-xs text-gold">
              {groupBalanceWarning}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
