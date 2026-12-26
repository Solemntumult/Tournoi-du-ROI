"use client";

import { useEffect, useState } from "react";
import {
  isSoundEnabled,
  playSoundEnabledFeedback,
  setSoundEnabled,
  unlockAudio,
} from "@/lib/sound";
import {
  isLogoHoldModeEnabled,
  setLogoHoldModeEnabled,
} from "@/lib/ui-settings";
import {
  BellIcon,
  CloseIcon,
  SettingsIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from "@/components/ChessIcons";

function readNotificationPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return window.Notification.permission;
}

export function HeaderSettingsModal({ onClose }: { onClose: () => void }) {
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const [permission, setPermission] = useState<
    NotificationPermission | "unsupported"
  >(() => readNotificationPermission());
  const [logoHoldMode, setLogoHoldMode] = useState(() =>
    isLogoHoldModeEnabled()
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function handleToggleSound() {
    const next = !soundOn;
    setSoundEnabled(next);
    setSoundOn(next);
    if (next) {
      await unlockAudio();
      void playSoundEnabledFeedback();
    }
  }

  async function handleRequestNotifications() {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      const result = await window.Notification.requestPermission();
      setPermission(result);
    } catch {
      // Silencieux si bloqué par le navigateur.
    }
  }

  function handleToggleLogoMode(hold: boolean) {
    setLogoHoldMode(hold);
    setLogoHoldModeEnabled(hold);
  }

  return (
    <div
      className="tdr-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tdr-settings-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="tdr-modal space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-gold-border bg-gold-soft text-gold">
              <SettingsIcon className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="tdr-settings-title"
                className="font-display text-2xl font-bold text-ink leading-tight"
              >
                Paramètres
              </h2>
              <p className="text-xs text-ink-muted">
                Préférences de l&apos;interface et des alertes de partie.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer les paramètres"
            className="tdr-btn-icon shrink-0"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Sons et alertes Lichess */}
        <section className="rounded-[12px] border-2 border-line-strong bg-surface/65 p-4 space-y-3">
          <div className="space-y-1">
            <h3 className="text-xs font-bold uppercase tracking-[0.07em] text-ink">
              Alertes et sons de partie
            </h3>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Après avoir ouvert votre lien Lichess, gardez l&apos;onglet ouvert
              en arrière-plan pour recevoir l&apos;alerte sonore et navigateur en
              cas d&apos;absence adverse.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleToggleSound}
              className="tdr-btn-secondary tdr-btn-sm"
            >
              {soundOn ? (
                <>
                  <VolumeOnIcon className="h-3.5 w-3.5 text-gold" />
                  <span>Sons actifs · 15 s, 3 s et forfait</span>
                </>
              ) : (
                <>
                  <VolumeOffIcon className="h-3.5 w-3.5 text-ink-muted" />
                  <span>Sons coupés</span>
                </>
              )}
            </button>

            {permission === "default" ? (
              <button
                type="button"
                onClick={handleRequestNotifications}
                className="tdr-btn-primary tdr-btn-sm"
              >
                <BellIcon className="h-3.5 w-3.5" />
                <span>Activer les alertes navigateur</span>
              </button>
            ) : permission === "granted" ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-win-border bg-win-soft px-3 py-1 text-xs font-semibold text-win">
                <BellIcon className="h-3.5 w-3.5" />
                <span>Alertes navigateur actives</span>
              </span>
            ) : permission === "denied" ? (
              <span className="text-xs text-ink-muted">
                Alertes navigateur bloquées dans les réglages du navigateur.
              </span>
            ) : null}
          </div>
        </section>

        {/* Comportement du logo interactif */}
        <section className="rounded-[12px] border-2 border-line-strong bg-surface/65 p-4 space-y-3">
          <div className="space-y-1">
            <h3 className="text-xs font-bold uppercase tracking-[0.07em] text-ink">
              Animation du blason EPAC
            </h3>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Choisissez la réaction des pièces lorsque vous cliquez sur une
              partie du logo sur la page d&apos;accueil.
            </p>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => handleToggleLogoMode(false)}
              className={`rounded-[10px] border-2 px-3.5 py-2.5 text-left text-xs transition-colors ${
                !logoHoldMode
                  ? "border-gold-border bg-gold-soft text-ink font-semibold"
                  : "border-line bg-card text-ink-secondary hover:text-ink"
              }`}
            >
              <span className="block font-bold text-ink">
                Réassemblage automatique
              </span>
              <span className="mt-0.5 block text-[11px] font-normal text-ink-secondary">
                La pièce se détache puis revient se verrouiller seule.
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleToggleLogoMode(true)}
              className={`rounded-[10px] border-2 px-3.5 py-2.5 text-left text-xs transition-colors ${
                logoHoldMode
                  ? "border-gold-border bg-gold-soft text-ink font-semibold"
                  : "border-line bg-card text-ink-secondary hover:text-ink"
              }`}
            >
              <span className="block font-bold text-ink">
                Maintien jusqu&apos;au clic
              </span>
              <span className="mt-0.5 block text-[11px] font-normal text-ink-secondary">
                Les pièces touchées restent détachées tant que vous ne recliquez pas.
              </span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
