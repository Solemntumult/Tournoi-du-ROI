"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

function formatRemaining(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Compte à rebours (décrément seconde par seconde) du temps de repos avant
 * la reprise des prochains matchs. À zéro, déclenche une synchronisation puis
 * rafraîchit la page pour afficher les nouveaux liens Lichess.
 */
export function TempoCountdown({
  tournamentId,
  resumeAtIso,
  serverNowIso,
  message,
}: {
  tournamentId: string;
  resumeAtIso: string;
  serverNowIso: string;
  message: string;
}) {
  const router = useRouter();
  const [remainingSeconds, setRemainingSeconds] = useState(() => {
    const remainingMs = Date.parse(resumeAtIso) - Date.parse(serverNowIso);
    return Number.isFinite(remainingMs)
      ? Math.max(0, Math.ceil(remainingMs / 1000))
      : 0;
  });
  const triggeredRef = useRef(false);

  useEffect(() => {
    const offsetMs = Date.parse(serverNowIso) - Date.now();
    const targetMs = Date.parse(resumeAtIso);
    if (!Number.isFinite(targetMs) || !Number.isFinite(offsetMs)) return;

    const tick = () => {
      const remainingMs = targetMs - (Date.now() + offsetMs);
      setRemainingSeconds(Math.max(0, Math.ceil(remainingMs / 1000)));
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [resumeAtIso, serverNowIso]);

  useEffect(() => {
    if (remainingSeconds > 0 || triggeredRef.current) return;
    triggeredRef.current = true;

    let cancelled = false;
    (async () => {
      try {
        await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tournamentId }),
        });
      } catch {
        // Silencieux : la synchronisation automatique périodique prendra le relais.
      }
      if (!cancelled) router.refresh();
    })();

    return () => {
      cancelled = true;
    };
  }, [remainingSeconds, router, tournamentId]);

  if (remainingSeconds <= 0) {
    return <span>Reprise imminente…</span>;
  }

  return (
    <span>
      {message}{" "}
      <strong className="font-semibold tabular-nums text-gold">
        {formatRemaining(remainingSeconds)}
      </strong>
    </span>
  );
}
