import { describe, expect, it } from "vitest";
import {
  NO_SHOW_FORFEIT_MS,
  evaluateNoShow,
  getNoShowKey,
  getNoShowKeysForGame,
  parseNoShowKey,
} from "@/lib/no-show";

describe("gestion du forfait automatique (absence 5 minutes)", () => {
  const t0 = 1_700_000_000_000;

  it("encode et décode les clés sync_state noshow", () => {
    const key = getNoShowKey("abc-123", "black");
    expect(key).toBe("noshow:abc-123:black");
    expect(parseNoShowKey(key)).toEqual({
      gameId: "abc-123",
      absentSide: "black",
    });
    expect(getNoShowKeysForGame("abc-123")).toEqual([
      "noshow:abc-123:white",
      "noshow:abc-123:black",
    ]);
    expect(parseNoShowKey("pause:abc-123")).toBeNull();
  });

  it("démarre le compteur de 5 minutes quand un seul joueur est en ligne", () => {
    const res = evaluateNoShow({
      whiteOnline: true,
      blackOnline: false,
      existingAbsentSide: null,
      existingDeadlineMs: null,
      nowMs: t0,
    });
    expect(res).toEqual({
      action: "start",
      absentSide: "black",
      deadlineMs: t0 + NO_SHOW_FORFEIT_MS,
    });
  });

  it("conserve le compteur tant que les 5 minutes ne sont pas écoulées", () => {
    const deadline = t0 + NO_SHOW_FORFEIT_MS;
    const res = evaluateNoShow({
      whiteOnline: true,
      blackOnline: false,
      existingAbsentSide: "black",
      existingDeadlineMs: deadline,
      nowMs: t0 + 4 * 60 * 1000,
    });
    expect(res).toEqual({
      action: "keep",
      absentSide: "black",
      deadlineMs: deadline,
    });
  });

  it("déclare forfait le joueur absent après 5 minutes d'attente", () => {
    const deadline = t0 + NO_SHOW_FORFEIT_MS;
    const res = evaluateNoShow({
      whiteOnline: false,
      blackOnline: true,
      existingAbsentSide: "white",
      existingDeadlineMs: deadline,
      nowMs: deadline,
    });
    expect(res).toEqual({
      action: "forfeit",
      absentSide: "white",
      winnerSide: "black",
    });
  });

  it("efface le compteur si les deux joueurs sont en ligne ou tous deux hors ligne", () => {
    expect(
      evaluateNoShow({
        whiteOnline: true,
        blackOnline: true,
        existingAbsentSide: "black",
        existingDeadlineMs: t0 + 1000,
        nowMs: t0,
      })
    ).toEqual({ action: "clear" });

    expect(
      evaluateNoShow({
        whiteOnline: false,
        blackOnline: false,
        existingAbsentSide: "white",
        existingDeadlineMs: t0 + 1000,
        nowMs: t0,
      })
    ).toEqual({ action: "clear" });
  });

  it("réinitialise le compteur si les rôles s'inversent", () => {
    const res = evaluateNoShow({
      whiteOnline: false,
      blackOnline: true,
      existingAbsentSide: "black",
      existingDeadlineMs: t0 + 1000,
      nowMs: t0,
    });
    expect(res).toEqual({
      action: "start",
      absentSide: "white",
      deadlineMs: t0 + NO_SHOW_FORFEIT_MS,
    });
  });
});
