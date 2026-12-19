"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Déclenche une synchronisation idempotente côté serveur (protégée par le
 * verrou de 15 s en base) à l'ouverture de la page et périodiquement.
 */
export function AutoSync({
  tournamentId,
  enabled,
  intervalSeconds = 30,
}: {
  tournamentId: string;
  enabled: boolean;
  intervalSeconds?: number;
}) {
  const router = useRouter();
  const runningRef = useRef(false);

  useEffect(() => {
    if (!enabled) return;

    let active = true;

    async function runSync() {
      if (runningRef.current) return;
      runningRef.current = true;
      try {
        const res = await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tournamentId }),
        });
        if (!active || !res.ok) return;
        const data = (await res.json().catch(() => null)) as {
          updatedGames?: number;
          createdChallenges?: number;
          completedMatches?: number;
        } | null;

        if (
          data &&
          ((data.updatedGames ?? 0) > 0 ||
            (data.createdChallenges ?? 0) > 0 ||
            (data.completedMatches ?? 0) > 0)
        ) {
          router.refresh();
        }
      } catch {
        // Silencieux : ne perturbe pas la lecture publique.
      } finally {
        runningRef.current = false;
      }
    }

    runSync();
    const timer = window.setInterval(runSync, intervalSeconds * 1000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [enabled, intervalSeconds, router, tournamentId]);

  return null;
}
