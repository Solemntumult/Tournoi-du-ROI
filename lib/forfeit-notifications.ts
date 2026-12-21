/**
 * Logique pure de formatage et de filtrage des notifications de victoire
 * par forfait automatique (absence d'un joueur sur Lichess pendant 1 minute).
 */

export const FORFEIT_RECENT_WINDOW_MS = 30 * 60 * 1000;

export interface ForfeitedGameSummary {
  gameId: string;
  matchId: string;
  matchLabel: string;
  winnerId: string;
  winnerName: string;
  winnerUsername: string;
  loserId: string;
  loserName: string;
  loserUsername: string;
  updatedAtIso: string;
}

export interface ForfeitAlertContent {
  title: string;
  body: string;
  tabTitle: string;
  isPersonalWin: boolean;
  isPersonalLoss: boolean;
}

/**
 * Construit le texte de notification (navigateur, onglet et bandeau en page)
 * adapté selon que l'utilisateur consulte sa page joueur ou la vue publique.
 */
export function buildForfeitAlertContent(
  forfeit: ForfeitedGameSummary,
  currentPlayerId?: string | null
): ForfeitAlertContent {
  if (currentPlayerId && currentPlayerId === forfeit.winnerId) {
    return {
      title: "Victoire par forfait !",
      body: `${forfeit.loserName} (@${forfeit.loserUsername}) est resté hors ligne plus d'1 minute sur Lichess. Vous remportez « ${forfeit.matchLabel} ».`,
      tabTitle: "Victoire par forfait ! — Tournoi du Roi",
      isPersonalWin: true,
      isPersonalLoss: false,
    };
  }

  if (currentPlayerId && currentPlayerId === forfeit.loserId) {
    return {
      title: "Défaite par forfait",
      body: `Vous êtes resté hors ligne plus d'1 minute sur Lichess pour « ${forfeit.matchLabel} ». ${forfeit.winnerName} (@${forfeit.winnerUsername}) remporte la partie.`,
      tabTitle: "Match terminé (forfait) — Tournoi du Roi",
      isPersonalWin: false,
      isPersonalLoss: true,
    };
  }

  return {
    title: `Victoire par forfait — ${forfeit.winnerName}`,
    body: `${forfeit.winnerName} (@${forfeit.winnerUsername}) remporte « ${forfeit.matchLabel} » suite à l'absence de ${forfeit.loserName} (@${forfeit.loserUsername}) pendant plus d'1 minute.`,
    tabTitle: `Forfait : ${forfeit.winnerName} gagne — Tournoi du Roi`,
    isPersonalWin: false,
    isPersonalLoss: false,
  };
}

/**
 * Sélectionne les forfaits à afficher dans le bandeau d'alerte :
 * - non ignorés par l'utilisateur (`dismissedIds`)
 * - et soit suivis après un clic sur le lien Lichess (`watchedIds`),
 *   soit survenus récemment (dans les 30 dernières minutes)
 * - sur une page joueur (`currentPlayerId`), ne retient que les parties de ce joueur.
 */
export function selectVisibleForfeits(params: {
  forfeits: readonly ForfeitedGameSummary[];
  watchedIds: ReadonlySet<string>;
  dismissedIds: ReadonlySet<string>;
  currentPlayerId?: string | null;
  nowMs?: number;
  recentWindowMs?: number;
}): ForfeitedGameSummary[] {
  const {
    forfeits,
    watchedIds,
    dismissedIds,
    currentPlayerId,
    nowMs = Date.now(),
    recentWindowMs = FORFEIT_RECENT_WINDOW_MS,
  } = params;

  return forfeits
    .filter((f) => {
      if (dismissedIds.has(f.gameId)) return false;
      if (
        currentPlayerId &&
        f.winnerId !== currentPlayerId &&
        f.loserId !== currentPlayerId
      ) {
        return false;
      }
      if (watchedIds.has(f.gameId)) return true;

      const updatedMs = Date.parse(f.updatedAtIso);
      return Number.isFinite(updatedMs) && nowMs - updatedMs <= recentWindowMs;
    })
    .sort((a, b) => Date.parse(b.updatedAtIso) - Date.parse(a.updatedAtIso));
}
