"use client";

import { ExternalLinkIcon } from "@/components/ChessIcons";
import { unlockAudio } from "@/lib/sound";

const WATCHED_STORAGE_PREFIX = "tdr:watched-games:";

export function getWatchedGamesKey(tournamentId: string): string {
  return `${WATCHED_STORAGE_PREFIX}${tournamentId}`;
}

export function readWatchedGameIds(tournamentId: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(getWatchedGamesKey(tournamentId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === "string"));
  } catch {
    return new Set();
  }
}

function recordWatchedGame(tournamentId: string, gameId: string): void {
  if (typeof window === "undefined") return;
  try {
    const existing = readWatchedGameIds(tournamentId);
    existing.add(gameId);
    window.localStorage.setItem(
      getWatchedGamesKey(tournamentId),
      JSON.stringify(Array.from(existing).slice(-50))
    );
  } catch {
    // Ignore si le stockage local est indisponible.
  }
}

/**
 * Lien vers une partie Lichess qui mémorise la partie suivie localement,
 * déverrouille l'audio et sollicite la permission de notification navigateur
 * afin d'alerter le joueur dès qu'un forfait adverse est prononcé.
 */
export function LichessGameLink({
  tournamentId,
  gameId,
  href,
  label,
  className,
  iconClassName = "h-3.5 w-3.5",
}: {
  tournamentId: string;
  gameId: string;
  href: string;
  label: string;
  className: string;
  iconClassName?: string;
}) {
  function handleClick() {
    recordWatchedGame(tournamentId, gameId);
    void unlockAudio();

    if (
      typeof window !== "undefined" &&
      "Notification" in window &&
      window.Notification.permission === "default"
    ) {
      void window.Notification.requestPermission().catch(() => {});
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("tdr:game-link-clicked", {
          detail: { tournamentId, gameId },
        })
      );
    }
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={handleClick}
      className={className}
    >
      <span>{label}</span>
      <ExternalLinkIcon className={iconClassName} />
    </a>
  );
}
