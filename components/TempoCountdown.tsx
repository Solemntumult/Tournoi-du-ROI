"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { evaluateTempoSoundCue } from "@/lib/countdown-sound";
import {
  ensureAudioUnlockListeners,
  isSoundEnabled,
  playSoundEnabledFeedback,
  playTempoSound,
  setSoundEnabled,
  unlockAudio,
} from "@/lib/sound";
import { VolumeOffIcon, VolumeOnIcon } from "@/components/ChessIcons";

function formatRemaining(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Compte à rebours (décrément seconde par seconde) du temps de repos avant
 * la reprise des prochains matchs. Émet un signal sonore à 15 s, à 3 s et à
 * la reprise (0 s), puis déclenche une synchronisation et rafraîchit la page.
 */
export function TempoCountdown({
  tournamentId,
  duelId,
  resumeAtIso,
  serverNowIso,
  message,
}: {
  tournamentId?: string;
  duelId?: string;
  resumeAtIso: string;
  serverNowIso: string;
  message: string;
}) {
  const router = useRouter();
  const [initialSeconds] = useState(() => {
    const remainingMs = Date.parse(resumeAtIso) - Date.parse(serverNowIso);
    return Number.isFinite(remainingMs)
      ? Math.max(0, Math.ceil(remainingMs / 1000))
      : 0;
  });
  const [remainingSeconds, setRemainingSeconds] = useState(initialSeconds);
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());

  const triggeredRef = useRef(false);
  const played15sRef = useRef(false);
  const played3sRef = useRef(false);
  const played0sRef = useRef(false);

  useEffect(() => {
    ensureAudioUnlockListeners();
  }, []);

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
    if (!soundOn) return;
    const cue = evaluateTempoSoundCue({
      initialSeconds,
      remainingSeconds,
      played15s: played15sRef.current,
      played3s: played3sRef.current,
      played0s: played0sRef.current,
    });
    if (!cue) return;

    if (cue === "warning_15s") played15sRef.current = true;
    if (cue === "countdown_3s") played3sRef.current = true;
    if (cue === "resume_0s") played0sRef.current = true;

    void playTempoSound(cue);
  }, [initialSeconds, remainingSeconds, soundOn]);

  useEffect(() => {
    if (remainingSeconds > 0 || triggeredRef.current) return;
    triggeredRef.current = true;

    let cancelled = false;
    (async () => {
      try {
        await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(duelId ? { duelId } : { tournamentId }),
        });
      } catch {
        // Silencieux : la synchronisation automatique périodique prendra le relais.
      }
      if (!cancelled) router.refresh();
    })();

    return () => {
      cancelled = true;
    };
  }, [duelId, remainingSeconds, router, tournamentId]);

  async function handleToggleSound() {
    const next = !soundOn;
    setSoundEnabled(next);
    setSoundOn(next);
    if (next) {
      await unlockAudio();
      void playSoundEnabledFeedback();
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {remainingSeconds <= 0 ? (
        <span>Reprise imminente…</span>
      ) : (
        <span>
          {message}{" "}
          <strong className="font-semibold tabular-nums text-gold">
            {formatRemaining(remainingSeconds)}
          </strong>
        </span>
      )}

      <button
        type="button"
        onClick={handleToggleSound}
        title={
          soundOn
            ? "Alertes sonores actives à 15 s et 3 s · cliquer pour couper"
            : "Activer les alertes sonores à 15 s et 3 s"
        }
        className="inline-flex items-center gap-1 rounded-md border border-gold-border/70 bg-card/80 px-2 py-0.5 text-[11px] font-medium text-ink-secondary hover:border-gold hover:text-gold transition-colors"
      >
        {soundOn ? (
          <>
            <VolumeOnIcon className="h-3.5 w-3.5 text-gold" />
            <span>Son activé · 15 s / 3 s</span>
          </>
        ) : (
          <>
            <VolumeOffIcon className="h-3.5 w-3.5 text-ink-muted" />
            <span>Son coupé</span>
          </>
        )}
      </button>
    </span>
  );
}
