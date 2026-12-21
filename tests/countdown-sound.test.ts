import { describe, expect, it } from "vitest";
import {
  TEMPO_COUNTDOWN_SECONDS,
  TEMPO_WARNING_SECONDS,
  evaluateTempoSoundCue,
} from "@/lib/countdown-sound";

describe("déclenchement sonore des temps de repos", () => {
  it("déclenche le signal d'avertissement à 15 secondes pour une pause de 2 min 30", () => {
    expect(TEMPO_WARNING_SECONDS).toBe(15);
    expect(TEMPO_COUNTDOWN_SECONDS).toBe(3);

    expect(
      evaluateTempoSoundCue({
        initialSeconds: 150,
        remainingSeconds: 16,
        played15s: false,
        played3s: false,
        played0s: false,
      })
    ).toBeNull();

    expect(
      evaluateTempoSoundCue({
        initialSeconds: 150,
        remainingSeconds: 15,
        played15s: false,
        played3s: false,
        played0s: false,
      })
    ).toBe("warning_15s");

    expect(
      evaluateTempoSoundCue({
        initialSeconds: 150,
        remainingSeconds: 15,
        played15s: true,
        played3s: false,
        played0s: false,
      })
    ).toBeNull();
  });

  it("déclenche le signal de compte à rebours à 3 secondes puis reprise à 0 seconde", () => {
    expect(
      evaluateTempoSoundCue({
        initialSeconds: 150,
        remainingSeconds: 3,
        played15s: true,
        played3s: false,
        played0s: false,
      })
    ).toBe("countdown_3s");

    expect(
      evaluateTempoSoundCue({
        initialSeconds: 150,
        remainingSeconds: 2,
        played15s: true,
        played3s: true,
        played0s: false,
      })
    ).toBeNull();

    expect(
      evaluateTempoSoundCue({
        initialSeconds: 150,
        remainingSeconds: 0,
        played15s: true,
        played3s: true,
        played0s: false,
      })
    ).toBe("resume_0s");
  });

  it("gère les sauts de seconde et les ouvertures tardives de page", () => {
    // Saut de 16 à 14 : doit tout de même jouer warning_15s.
    expect(
      evaluateTempoSoundCue({
        initialSeconds: 60,
        remainingSeconds: 14,
        played15s: false,
        played3s: false,
        played0s: false,
      })
    ).toBe("warning_15s");

    // Ouverture de la page à 10 s restantes : ne rejoue pas 15 s en retard, mais jouera 3 s.
    expect(
      evaluateTempoSoundCue({
        initialSeconds: 10,
        remainingSeconds: 10,
        played15s: false,
        played3s: false,
        played0s: false,
      })
    ).toBeNull();

    expect(
      evaluateTempoSoundCue({
        initialSeconds: 10,
        remainingSeconds: 3,
        played15s: false,
        played3s: false,
        played0s: false,
      })
    ).toBe("countdown_3s");
  });
});
