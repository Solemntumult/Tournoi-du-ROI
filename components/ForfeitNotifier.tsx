"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  buildForfeitAlertContent,
  selectVisibleForfeits,
  type ForfeitedGameSummary,
} from "@/lib/forfeit-notifications";
import { ensureAudioUnlockListeners, playForfeitVictorySound } from "@/lib/sound";
import { readWatchedGameIds } from "@/components/LichessGameLink";
import { CheckIcon, CloseIcon } from "@/components/ChessIcons";

const DISMISSED_STORAGE_PREFIX = "tdr:dismissed-forfeits:";
const NOTIFIED_STORAGE_PREFIX = "tdr:notified-forfeits:";

function readIdSet(key: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === "string"));
  } catch {
    return new Set();
  }
}

function writeIdSet(key: string, ids: Set<string>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(Array.from(ids).slice(-80)));
  } catch {
    // Ignore si le stockage local est indisponible.
  }
}

export function ForfeitNotifier({
  tournamentId,
  forfeitedGames,
  currentPlayerId = null,
}: {
  tournamentId: string;
  forfeitedGames: ForfeitedGameSummary[];
  currentPlayerId?: string | null;
  hasWaitingGames?: boolean;
  showWaitingTip?: boolean;
}) {
  const dismissedKey = `${DISMISSED_STORAGE_PREFIX}${tournamentId}`;
  const notifiedKey = `${NOTIFIED_STORAGE_PREFIX}${tournamentId}`;

  const [liveForfeits, setLiveForfeits] = useState<ForfeitedGameSummary[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() =>
    readIdSet(dismissedKey)
  );
  const [watchedIds, setWatchedIds] = useState<Set<string>>(() =>
    readWatchedGameIds(tournamentId)
  );

  const originalTitleRef = useRef<string | null>(null);

  useEffect(() => {
    ensureAudioUnlockListeners();

    const restoreTitle = () => {
      if (document.visibilityState === "visible" && originalTitleRef.current) {
        document.title = originalTitleRef.current;
        originalTitleRef.current = null;
      }
    };

    const handleLinkClicked = (event: Event) => {
      const custom = event as CustomEvent<{
        tournamentId?: string;
        gameId?: string;
      }>;
      if (custom.detail?.tournamentId !== tournamentId || !custom.detail.gameId) {
        return;
      }
      const clickedId = custom.detail.gameId;
      setWatchedIds((prev) => {
        const next = new Set(prev);
        next.add(clickedId);
        return next;
      });
    };

    const handleSyncResult = (event: Event) => {
      const custom = event as CustomEvent<{
        tournamentId?: string;
        forfeitedGames?: ForfeitedGameSummary[];
      }>;
      if (custom.detail?.tournamentId !== tournamentId) return;
      const incoming = custom.detail.forfeitedGames ?? [];
      if (incoming.length === 0) return;

      setLiveForfeits((prev) => {
        const existingIds = new Set(prev.map((item) => item.gameId));
        const added = incoming.filter((item) => !existingIds.has(item.gameId));
        return added.length > 0 ? [...added, ...prev] : prev;
      });

      const alreadyNotified = readIdSet(notifiedKey);
      for (const item of incoming) {
        if (
          currentPlayerId &&
          item.winnerId !== currentPlayerId &&
          item.loserId !== currentPlayerId
        ) {
          continue;
        }
        if (alreadyNotified.has(item.gameId)) continue;
        alreadyNotified.add(item.gameId);

        const alert = buildForfeitAlertContent(item, currentPlayerId);
        if (!alert.isPersonalLoss) {
          void playForfeitVictorySound();
        }

        if (document.hidden) {
          if (!originalTitleRef.current) {
            originalTitleRef.current = document.title;
          }
          document.title = alert.tabTitle;
        }

        if ("Notification" in window && window.Notification.permission === "granted") {
          try {
            const notif = new window.Notification(alert.title, {
              body: alert.body,
              tag: `tdr-forfeit-${item.gameId}`,
              requireInteraction: true,
            });
            notif.onclick = () => {
              window.focus();
              notif.close();
            };
          } catch {
            // Ignore si les notifications système sont bloquées par l'OS.
          }
        }
      }
      writeIdSet(notifiedKey, alreadyNotified);
    };

    document.addEventListener("visibilitychange", restoreTitle);
    window.addEventListener("tdr:game-link-clicked", handleLinkClicked);
    window.addEventListener("tdr:sync-result", handleSyncResult);

    return () => {
      document.removeEventListener("visibilitychange", restoreTitle);
      window.removeEventListener("tdr:game-link-clicked", handleLinkClicked);
      window.removeEventListener("tdr:sync-result", handleSyncResult);
      if (originalTitleRef.current) {
        document.title = originalTitleRef.current;
        originalTitleRef.current = null;
      }
    };
  }, [currentPlayerId, notifiedKey, tournamentId]);

  // Fusionne les forfaits reçus du serveur et ceux détectés en direct.
  const mergedById = new Map<string, ForfeitedGameSummary>();
  for (const item of [...liveForfeits, ...forfeitedGames]) {
    if (!mergedById.has(item.gameId)) {
      mergedById.set(item.gameId, item);
    }
  }

  const visibleForfeits = selectVisibleForfeits({
    forfeits: Array.from(mergedById.values()),
    watchedIds,
    dismissedIds,
    currentPlayerId,
  });

  function handleDismiss(gameId: string) {
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(gameId);
      writeIdSet(dismissedKey, next);
      return next;
    });
  }

  if (visibleForfeits.length === 0) {
    return null;
  }

  return (
    <div className="space-y-3 animate-reveal">
      {visibleForfeits.map((forfeit) => {
        const alert = buildForfeitAlertContent(forfeit, currentPlayerId);
        return (
          <div
            key={forfeit.gameId}
            role="status"
            className={`flex items-start justify-between gap-4 rounded-[14px] border-2 px-4 py-3.5 text-sm shadow-sm ${
              alert.isPersonalLoss
                ? "border-loss-border bg-loss-soft text-ink"
                : "border-win-border bg-win-soft text-ink"
            }`}
          >
            <div className="flex items-start gap-3">
              <span
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                  alert.isPersonalLoss
                    ? "border-loss-border bg-card text-loss"
                    : "border-win-border bg-card text-win"
                }`}
              >
                <CheckIcon className="h-4 w-4" />
              </span>
              <div className="space-y-1">
                <p
                  className={`font-semibold ${
                    alert.isPersonalLoss ? "text-loss" : "text-win"
                  }`}
                >
                  {alert.title}
                </p>
                <p className="text-sm leading-relaxed text-ink-secondary">
                  {alert.body}
                </p>
                {!currentPlayerId ? (
                  <p className="pt-0.5 text-xs">
                    <Link
                      href={`/t/${tournamentId}/joueur/${encodeURIComponent(
                        forfeit.winnerUsername.toLowerCase()
                      )}`}
                      className="font-semibold text-gold hover:underline"
                    >
                      Voir la fiche de {forfeit.winnerName} →
                    </Link>
                  </p>
                ) : null}
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleDismiss(forfeit.gameId)}
              aria-label="Fermer la notification"
              className="tdr-btn-icon shrink-0"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
