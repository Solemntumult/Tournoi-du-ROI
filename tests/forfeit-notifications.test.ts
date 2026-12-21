import { describe, expect, it } from "vitest";
import {
  FORFEIT_RECENT_WINDOW_MS,
  buildForfeitAlertContent,
  selectVisibleForfeits,
  type ForfeitedGameSummary,
} from "@/lib/forfeit-notifications";

const sampleForfeit: ForfeitedGameSummary = {
  gameId: "game-1",
  matchId: "match-1",
  matchLabel: "Phase des poules — Match n°1",
  winnerId: "player-a",
  winnerName: "Alice",
  winnerUsername: "AliceChess",
  loserId: "player-b",
  loserName: "Bob",
  loserUsername: "BobChess",
  updatedAtIso: "2026-12-21T20:00:00.000Z",
};

describe("notifications de victoire par forfait", () => {
  it("formate un message personnalisé pour le joueur vainqueur", () => {
    const alert = buildForfeitAlertContent(sampleForfeit, "player-a");
    expect(alert.isPersonalWin).toBe(true);
    expect(alert.isPersonalLoss).toBe(false);
    expect(alert.title).toContain("Victoire par forfait");
    expect(alert.body).toContain("@BobChess");
    expect(alert.body).toContain("Vous remportez");
  });

  it("formate un message personnalisé pour le joueur déclaré forfait", () => {
    const alert = buildForfeitAlertContent(sampleForfeit, "player-b");
    expect(alert.isPersonalWin).toBe(false);
    expect(alert.isPersonalLoss).toBe(true);
    expect(alert.title).toContain("Défaite par forfait");
    expect(alert.body).toContain("Alice");
  });

  it("formate un message public clair sur la page générale des matchs", () => {
    const alert = buildForfeitAlertContent(sampleForfeit, null);
    expect(alert.isPersonalWin).toBe(false);
    expect(alert.isPersonalLoss).toBe(false);
    expect(alert.title).toContain("Alice");
    expect(alert.body).toContain("@AliceChess");
    expect(alert.body).toContain("@BobChess");
  });

  it("filtre les forfaits récents, suivis et non ignorés", () => {
    const nowMs = Date.parse("2026-12-21T20:10:00.000Z");
    const oldForfeit: ForfeitedGameSummary = {
      ...sampleForfeit,
      gameId: "game-old",
      updatedAtIso: new Date(nowMs - FORFEIT_RECENT_WINDOW_MS - 60_000).toISOString(),
    };
    const otherMatchForfeit: ForfeitedGameSummary = {
      ...sampleForfeit,
      gameId: "game-other",
      winnerId: "player-c",
      loserId: "player-d",
      updatedAtIso: "2026-12-21T20:09:00.000Z",
    };

    // Sur vue publique : garde les récents et les suivis, exclut les ignorés.
    expect(
      selectVisibleForfeits({
        forfeits: [sampleForfeit, oldForfeit, otherMatchForfeit],
        watchedIds: new Set(["game-old"]),
        dismissedIds: new Set(["game-other"]),
        nowMs,
      }).map((f) => f.gameId)
    ).toEqual(["game-1", "game-old"]);

    // Sur page joueur : ne garde que les parties de ce joueur.
    expect(
      selectVisibleForfeits({
        forfeits: [sampleForfeit, otherMatchForfeit],
        watchedIds: new Set(),
        dismissedIds: new Set(),
        currentPlayerId: "player-a",
        nowMs,
      }).map((f) => f.gameId)
    ).toEqual(["game-1"]);
  });
});
