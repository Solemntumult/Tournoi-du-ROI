"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { ForfeitedGameSummary } from "@/lib/forfeit-notifications";

/**
 * Déclenche une synchronisation idempotente côté serveur (protégée par le
 * verrou de 15 s en base) à l'ouverture de la page, périodiquement, lors du
 * retour sur l'onglet et à l'échéance des délais d'absence.
 */
export function AutoSync({
  tournamentId,
  leagueId,
  duelId,
  enabled,
  intervalSeconds,
  hasWaitingGames = false,
  noShowDeadlinesIso = [],
  serverNowIso,
}: {
  tournamentId?: string;
  leagueId?: string;
  duelId?: string;
  enabled: boolean;
  intervalSeconds?: number;
  hasWaitingGames?: boolean;
  noShowDeadlinesIso?: string[];
  serverNowIso?: string;
}) {
  const router = useRouter();
  const runningRef = useRef(false);
  const scopeId = tournamentId ?? leagueId ?? duelId ?? "";
  const effectiveInterval = intervalSeconds ?? (hasWaitingGames ? 16 : 30);
  const deadlinesKey = noShowDeadlinesIso.join("|");

  useEffect(() => {
    if (!enabled || !scopeId) return;

    let active = true;
    const syncPayload = tournamentId
      ? { tournamentId }
      : leagueId
        ? { leagueId }
        : { duelId };

    async function runSync() {
      if (runningRef.current) return;
      runningRef.current = true;
      try {
        const res = await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(syncPayload),
        });
        if (!active || !res.ok) return;
        const data = (await res.json().catch(() => null)) as {
          updatedGames?: number;
          createdChallenges?: number;
          completedMatches?: number;
          completedRounds?: number;
          duelCompleted?: boolean;
          createdDuelId?: string | null;
          forfeitedGames?: ForfeitedGameSummary[];
        } | null;

        if (!data) return;

        if (data.forfeitedGames && data.forfeitedGames.length > 0) {
          window.dispatchEvent(
            new CustomEvent("tdr:sync-result", {
              detail: {
                tournamentId: scopeId,
                forfeitedGames: data.forfeitedGames,
              },
            })
          );
        }

        if (
          (data.updatedGames ?? 0) > 0 ||
          (data.createdChallenges ?? 0) > 0 ||
          (data.completedMatches ?? 0) > 0 ||
          (data.completedRounds ?? 0) > 0 ||
          Boolean(data.duelCompleted) ||
          Boolean(data.createdDuelId) ||
          (data.forfeitedGames?.length ?? 0) > 0
        ) {
          router.refresh();
        }
      } catch {
        // Silencieux : ne perturbe pas la lecture publique.
      } finally {
        runningRef.current = false;
      }
    }

    void runSync();
    const timer = window.setInterval(() => {
      void runSync();
    }, effectiveInterval * 1000);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void runSync();
      }
    };
    const handleFocus = () => {
      void runSync();
    };
    const handleLinkClicked = (event: Event) => {
      const custom = event as CustomEvent<{ tournamentId?: string }>;
      if (custom.detail?.tournamentId === scopeId) {
        window.setTimeout(() => {
          void runSync();
        }, 1200);
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("tdr:game-link-clicked", handleLinkClicked);

    // Déclenche une synchronisation ciblée juste après l'échéance d'un compteur d'absence.
    const offsetMs = serverNowIso ? Date.parse(serverNowIso) - Date.now() : 0;
    const safeOffset = Number.isFinite(offsetMs) ? offsetMs : 0;
    const deadlineTimers: number[] = [];

    for (const iso of noShowDeadlinesIso) {
      const targetMs = Date.parse(iso);
      if (!Number.isFinite(targetMs)) continue;
      const delayMs = Math.max(2000, targetMs - (Date.now() + safeOffset) + 1500);
      if (delayMs <= 5 * 60 * 1000) {
        deadlineTimers.push(
          window.setTimeout(() => {
            void runSync();
          }, delayMs)
        );
      }
    }

    return () => {
      active = false;
      window.clearInterval(timer);
      for (const t of deadlineTimers) {
        window.clearTimeout(t);
      }
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("tdr:game-link-clicked", handleLinkClicked);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, effectiveInterval, router, scopeId, tournamentId, leagueId, duelId, deadlinesKey, serverNowIso]);

  return null;
}
