"use client";

import { useEffect, useState } from "react";

/**
 * Compte à rebours seconde par seconde avant le forfait automatique
 * pour absence (1 minute) sur Lichess.
 */
export function NoShowCountdown({
  deadlineIso,
  serverNowIso,
}: {
  deadlineIso: string;
  serverNowIso: string;
}) {
  const [remainingSeconds, setRemainingSeconds] = useState(() => {
    const remainingMs = Date.parse(deadlineIso) - Date.parse(serverNowIso);
    return Number.isFinite(remainingMs)
      ? Math.max(0, Math.ceil(remainingMs / 1000))
      : 0;
  });

  useEffect(() => {
    const offsetMs = Date.parse(serverNowIso) - Date.now();
    const targetMs = Date.parse(deadlineIso);
    if (!Number.isFinite(targetMs) || !Number.isFinite(offsetMs)) return;

    const tick = () => {
      const remainingMs = targetMs - (Date.now() + offsetMs);
      setRemainingSeconds(Math.max(0, Math.ceil(remainingMs / 1000)));
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [deadlineIso, serverNowIso]);

  if (remainingSeconds <= 0) {
    return <span>imminent</span>;
  }

  return <span>dans {remainingSeconds} s</span>;
}
