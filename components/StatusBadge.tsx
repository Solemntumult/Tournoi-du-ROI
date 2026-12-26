const TOURNAMENT_BADGE_CONFIG: Record<
  string,
  { label: string; dotClass: string; badgeClass: string }
> = {
  inscriptions: {
    label: "À venir",
    dotClass: "bg-gold",
    badgeClass: "border-gold-border bg-gold-soft text-gold",
  },
  poules: {
    label: "En cours · Poules",
    dotClass: "bg-win",
    badgeClass: "border-win-border bg-win-soft text-win",
  },
  phase_finale: {
    label: "En cours · Phase finale",
    dotClass: "bg-win",
    badgeClass: "border-win-border bg-win-soft text-win",
  },
  termine: {
    label: "Terminé",
    dotClass: "bg-ink-muted",
    badgeClass: "border-line bg-surface text-ink-secondary",
  },
};

export function TournamentStatusBadge({
  status,
  compact = false,
  paused = false,
}: {
  status: string;
  compact?: boolean;
  paused?: boolean;
}) {
  if (paused && status !== "termine") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-border bg-gold-soft px-2.5 py-1 text-xs font-medium whitespace-nowrap text-gold">
        <span
          className="h-1.5 w-1.5 rounded-full bg-gold"
          aria-hidden="true"
        />
        {compact ? "En pause" : "En pause"}
      </span>
    );
  }

  const cfg = TOURNAMENT_BADGE_CONFIG[status] ?? {
    label: status,
    dotClass: "bg-ink-muted",
    badgeClass: "border-line bg-surface text-ink-secondary",
  };

  const label =
    compact && (status === "poules" || status === "phase_finale")
      ? "En cours"
      : cfg.label;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${cfg.badgeClass}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${cfg.dotClass}`}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}

const GAME_BADGE_CONFIG: Record<
  string,
  { label: string; dotClass: string; badgeClass: string }
> = {
  a_creer: {
    label: "À venir",
    dotClass: "bg-ink-muted",
    badgeClass: "border-line bg-surface text-ink-muted",
  },
  creee: {
    label: "À jouer",
    dotClass: "bg-gold",
    badgeClass: "border-gold-border bg-gold-soft text-gold",
  },
  en_cours: {
    label: "En cours",
    dotClass: "bg-win",
    badgeClass: "border-win-border bg-win-soft text-win",
  },
  terminee: {
    label: "Terminé",
    dotClass: "bg-ink-secondary",
    badgeClass: "border-line bg-surface text-ink-secondary",
  },
  annulee: {
    label: "Annulé",
    dotClass: "bg-loss",
    badgeClass: "border-loss-border bg-loss-soft text-loss",
  },
  expiree: {
    label: "Expiré",
    dotClass: "bg-loss",
    badgeClass: "border-loss-border bg-loss-soft text-loss",
  },
};

export function GameStatusBadge({ status }: { status: string }) {
  const cfg = GAME_BADGE_CONFIG[status] ?? {
    label: status,
    dotClass: "bg-ink-muted",
    badgeClass: "border-line bg-surface text-ink-secondary",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${cfg.badgeClass}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${cfg.dotClass}`}
        aria-hidden="true"
      />
      {cfg.label}
    </span>
  );
}

const LEAGUE_BADGE_CONFIG: Record<
  string,
  { label: string; dotClass: string; badgeClass: string }
> = {
  inscriptions: {
    label: "Inscriptions",
    dotClass: "bg-gold",
    badgeClass: "border-gold-border bg-gold-soft text-gold",
  },
  en_cours: {
    label: "En cours",
    dotClass: "bg-win",
    badgeClass: "border-win-border bg-win-soft text-win",
  },
  terminee: {
    label: "Terminée",
    dotClass: "bg-ink-muted",
    badgeClass: "border-line bg-surface text-ink-secondary",
  },
};

export function LeagueStatusBadge({
  status,
  paused = false,
}: {
  status: string;
  paused?: boolean;
}) {
  if (paused && status !== "terminee") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-border bg-gold-soft px-2.5 py-1 text-xs font-medium whitespace-nowrap text-gold">
        <span className="h-1.5 w-1.5 rounded-full bg-gold" aria-hidden="true" />
        En pause
      </span>
    );
  }

  const cfg = LEAGUE_BADGE_CONFIG[status] ?? {
    label: status,
    dotClass: "bg-ink-muted",
    badgeClass: "border-line bg-surface text-ink-secondary",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${cfg.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dotClass}`} aria-hidden="true" />
      {cfg.label}
    </span>
  );
}

const DUEL_BADGE_CONFIG: Record<
  string,
  { label: string; dotClass: string; badgeClass: string }
> = {
  en_attente: {
    label: "En attente",
    dotClass: "bg-gold",
    badgeClass: "border-gold-border bg-gold-soft text-gold",
  },
  en_cours: {
    label: "En cours",
    dotClass: "bg-win",
    badgeClass: "border-win-border bg-win-soft text-win",
  },
  termine: {
    label: "Terminé",
    dotClass: "bg-ink-muted",
    badgeClass: "border-line bg-surface text-ink-secondary",
  },
};

export function DuelStatusBadge({
  status,
  paused = false,
}: {
  status: string;
  paused?: boolean;
}) {
  if (paused && status !== "termine") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-border bg-gold-soft px-2.5 py-1 text-xs font-medium whitespace-nowrap text-gold">
        <span className="h-1.5 w-1.5 rounded-full bg-gold" aria-hidden="true" />
        En pause
      </span>
    );
  }

  const cfg = DUEL_BADGE_CONFIG[status] ?? {
    label: status,
    dotClass: "bg-ink-muted",
    badgeClass: "border-line bg-surface text-ink-secondary",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${cfg.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dotClass}`} aria-hidden="true" />
      {cfg.label}
    </span>
  );
}
