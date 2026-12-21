"use client";

import type { TempoSoundCue } from "./countdown-sound";

const SOUND_PREF_KEY = "tdr:sound-enabled";

let sharedAudioCtx: AudioContext | null = null;
let listenersAttached = false;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

function getOrCreateContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== "closed") {
    return sharedAudioCtx;
  }
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  try {
    sharedAudioCtx = new Ctor();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function isSoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(SOUND_PREF_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore si le stockage local est bloqué.
  }
}

export function isAudioReady(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(sharedAudioCtx && sharedAudioCtx.state === "running");
}

/**
 * Déverrouille le contexte audio lors d'un geste utilisateur (clic ou touche).
 */
export async function unlockAudio(): Promise<boolean> {
  const ctx = getOrCreateContext();
  if (!ctx) return false;
  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  return ctx.state === "running";
}

/**
 * Enregistre des écouteurs discrets pour débloquer Web Audio dès la première
 * interaction de l'utilisateur avec la page.
 */
export function ensureAudioUnlockListeners(): void {
  if (typeof window === "undefined" || listenersAttached) return;
  listenersAttached = true;

  const handleUnlock = () => {
    void unlockAudio().then((ready) => {
      if (ready) {
        window.removeEventListener("pointerdown", handleUnlock);
        window.removeEventListener("keydown", handleUnlock);
      }
    });
  };

  window.addEventListener("pointerdown", handleUnlock, { passive: true });
  window.addEventListener("keydown", handleUnlock, { passive: true });
}

interface ToneStep {
  frequency: number;
  startOffset: number;
  duration: number;
  gain?: number;
  type?: OscillatorType;
}

async function playToneSequence(steps: readonly ToneStep[]): Promise<boolean> {
  if (!isSoundEnabled()) return false;
  const ctx = getOrCreateContext();
  if (!ctx) return false;

  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }

  if (ctx.state !== "running") return false;

  const baseTime = ctx.currentTime + 0.02;
  for (const step of steps) {
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = step.type ?? "sine";
    osc.frequency.setValueAtTime(step.frequency, baseTime + step.startOffset);

    const peak = step.gain ?? 0.16;
    const start = baseTime + step.startOffset;
    const end = start + step.duration;

    gainNode.gain.setValueAtTime(0.0001, start);
    gainNode.gain.exponentialRampToValueAtTime(peak, start + 0.018);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc.start(start);
    osc.stop(end + 0.02);
  }

  return true;
}

/**
 * Joue le signal sonore correspondant au seuil du compte à rebours :
 * - 15 s : double carillon doux d'avertissement
 * - 3 s : triple bip ascendant imminent
 * - 0 s : note claire de reprise
 */
export function playTempoSound(cue: TempoSoundCue): Promise<boolean> {
  if (cue === "warning_15s") {
    return playToneSequence([
      { frequency: 587.33, startOffset: 0, duration: 0.14, gain: 0.14 },
      { frequency: 783.99, startOffset: 0.16, duration: 0.22, gain: 0.16 },
    ]);
  }

  if (cue === "countdown_3s") {
    return playToneSequence([
      { frequency: 659.25, startOffset: 0, duration: 0.11, gain: 0.16, type: "triangle" },
      { frequency: 783.99, startOffset: 0.15, duration: 0.11, gain: 0.17, type: "triangle" },
      { frequency: 987.77, startOffset: 0.3, duration: 0.22, gain: 0.19, type: "triangle" },
    ]);
  }

  return playToneSequence([
    { frequency: 783.99, startOffset: 0, duration: 0.12, gain: 0.15 },
    { frequency: 1046.5, startOffset: 0.13, duration: 0.3, gain: 0.18 },
  ]);
}

/**
 * Joue un court carillon d'activation lorsqu'on clique pour tester/activer le son.
 */
export function playSoundEnabledFeedback(): Promise<boolean> {
  return playToneSequence([
    { frequency: 659.25, startOffset: 0, duration: 0.09, gain: 0.11 },
    { frequency: 880, startOffset: 0.1, duration: 0.14, gain: 0.13 },
  ]);
}

/**
 * Joue un accord victorieux sobre lorsqu'un gain par forfait est détecté.
 */
export function playForfeitVictorySound(): Promise<boolean> {
  return playToneSequence([
    { frequency: 523.25, startOffset: 0, duration: 0.12, gain: 0.14 },
    { frequency: 659.25, startOffset: 0.11, duration: 0.12, gain: 0.15 },
    { frequency: 783.99, startOffset: 0.22, duration: 0.14, gain: 0.16 },
    { frequency: 1046.5, startOffset: 0.35, duration: 0.32, gain: 0.18 },
  ]);
}
