"use client";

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
  return (
    <details className="tdr-sec">
      <summary>
        <span>Paramètres du tournoi</span>
        <span className="tdr-sec-meta on">
          {clockLabel} · {rated ? "Classé" : "Amical"} · {roundWindowHours}h ·
          Armageddon {armageddonLabel}
        </span>
      </summary>

      <div className="tdr-sec-body bg-surface/40">
        <dl className="grid gap-5 text-sm leading-relaxed sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1">
            <dt className="tdr-label">Cadence</dt>
            <dd className="text-ink tabular-nums">
              {clockLabel} ({rated ? "parties classées" : "parties amicales"})
            </dd>
          </div>

          <div className="space-y-1">
            <dt className="tdr-label">Qualification</dt>
            <dd className="text-ink">{bracketSummary}</dd>
          </div>

          <div className="space-y-1">
            <dt className="tdr-label">Armageddon</dt>
            <dd className="text-ink tabular-nums">
              Blitz {armageddonLabel} (nulle = Noirs)
            </dd>
          </div>

          <div className="space-y-1">
            <dt className="tdr-label">Validité des défis</dt>
            <dd className="text-ink tabular-nums">{roundWindowHours} heures</dd>
          </div>

          <div className="space-y-1">
            <dt className="tdr-label">Barème &amp; Phase finale</dt>
            <dd className="text-ink">
              Poules 3 / 1 / 0 · Élimination en 3 parties
            </dd>
          </div>

          <div className="space-y-1">
            <dt className="tdr-label">Départages</dt>
            <dd className="text-ink">
              Points, confrontation directe, victoires
            </dd>
          </div>
        </dl>

        {groupBalanceWarning ? (
          <p className="tdr-note mt-4 text-xs text-gold">
            {groupBalanceWarning}
          </p>
        ) : null}
      </div>
    </details>
  );
}
