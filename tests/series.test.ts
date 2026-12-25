import { describe, expect, it } from "vitest";
import {
  drawArmageddonColors,
  evaluateSeries,
  getSeriesGameColors,
  resolveArmageddonWinner,
  resolveKnockoutGameSlot,
  type SeriesGameRecord,
} from "@/lib/series";

describe("séries de 3 parties (phase finale)", () => {
  it("alterne les couleurs : parties 1 et 3 inversées par rapport à la partie 2", () => {
    expect(getSeriesGameColors("A", "B", 1)).toEqual({
      whitePlayerId: "A",
      blackPlayerId: "B",
    });
    expect(getSeriesGameColors("A", "B", 2)).toEqual({
      whitePlayerId: "B",
      blackPlayerId: "A",
    });
    expect(getSeriesGameColors("A", "B", 3)).toEqual({
      whitePlayerId: "A",
      blackPlayerId: "B",
    });
  });

  it("applique l'arrêt anticipé dès 2-0", () => {
    const games: SeriesGameRecord[] = [
      {
        gameNumber: 1,
        isArmageddon: false,
        whitePlayerId: "A",
        blackPlayerId: "B",
        status: "terminee",
        result: "white", // A = 1, B = 0
      },
      {
        gameNumber: 2,
        isArmageddon: false,
        whitePlayerId: "B",
        blackPlayerId: "A",
        status: "terminee",
        result: "black", // A = 2, B = 0
      },
    ];

    const evalResult = evaluateSeries(games, "A", "B");
    expect(evalResult.isComplete).toBe(true);
    expect(evalResult.winnerId).toBe("A");
    expect(evalResult.loserId).toBe("B");
    expect(evalResult.scoreA).toBe(2);
    expect(evalResult.scoreB).toBe(0);
    expect(evalResult.nextAction).toBe("complete");
  });

  it("demande la partie 3 quand le score est 1,5 - 0,5 après 2 parties", () => {
    const games: SeriesGameRecord[] = [
      {
        gameNumber: 1,
        isArmageddon: false,
        whitePlayerId: "A",
        blackPlayerId: "B",
        status: "terminee",
        result: "white", // 1 - 0
      },
      {
        gameNumber: 2,
        isArmageddon: false,
        whitePlayerId: "B",
        blackPlayerId: "A",
        status: "terminee",
        result: "draw", // 1.5 - 0.5
      },
    ];

    const evalResult = evaluateSeries(games, "A", "B");
    expect(evalResult.isComplete).toBe(false);
    expect(evalResult.scoreA).toBe(1.5);
    expect(evalResult.scoreB).toBe(0.5);
    expect(evalResult.nextAction).toBe("create_game_3");
  });

  it("déclenche l'Armageddon en cas d'égalité après 3 parties (1,5 - 1,5)", () => {
    const games: SeriesGameRecord[] = [
      {
        gameNumber: 1,
        isArmageddon: false,
        whitePlayerId: "A",
        blackPlayerId: "B",
        status: "terminee",
        result: "white",
      },
      {
        gameNumber: 2,
        isArmageddon: false,
        whitePlayerId: "B",
        blackPlayerId: "A",
        status: "terminee",
        result: "white",
      },
      {
        gameNumber: 3,
        isArmageddon: false,
        whitePlayerId: "A",
        blackPlayerId: "B",
        status: "terminee",
        result: "draw",
      },
    ];

    const evalResult = evaluateSeries(games, "A", "B");
    expect(evalResult.isComplete).toBe(false);
    expect(evalResult.scoreA).toBe(1.5);
    expect(evalResult.scoreB).toBe(1.5);
    expect(evalResult.nextAction).toBe("create_armageddon");
  });

  it("à l'Armageddon, une nulle donne la victoire aux Noirs", () => {
    expect(resolveArmageddonWinner("A", "B", "white")).toBe("A");
    expect(resolveArmageddonWinner("A", "B", "black")).toBe("B");
    expect(resolveArmageddonWinner("A", "B", "draw")).toBe("B");

    const colors = drawArmageddonColors("A", "B", () => 1);
    expect(colors).toEqual({ whitePlayerId: "B", blackPlayerId: "A" });

    const games: SeriesGameRecord[] = [
      {
        gameNumber: 1,
        isArmageddon: false,
        whitePlayerId: "A",
        blackPlayerId: "B",
        status: "terminee",
        result: "draw",
      },
      {
        gameNumber: 2,
        isArmageddon: false,
        whitePlayerId: "B",
        blackPlayerId: "A",
        status: "terminee",
        result: "draw",
      },
      {
        gameNumber: 3,
        isArmageddon: false,
        whitePlayerId: "A",
        blackPlayerId: "B",
        status: "terminee",
        result: "draw",
      },
      {
        gameNumber: 4,
        isArmageddon: true,
        whitePlayerId: "B",
        blackPlayerId: "A",
        status: "terminee",
        result: "draw", // Noirs (A) gagnent
      },
    ];

    const evalResult = evaluateSeries(games, "A", "B");
    expect(evalResult.isComplete).toBe(true);
    expect(evalResult.decidedByArmageddon).toBe(true);
    expect(evalResult.winnerId).toBe("A");
    expect(evalResult.loserId).toBe("B");
  });

  it("réutilise une partie `a_creer` existante après reprise d'un tournoi", () => {
    const games: SeriesGameRecord[] = [
      {
        gameNumber: 1,
        isArmageddon: false,
        whitePlayerId: "A",
        blackPlayerId: "B",
        status: "a_creer",
        result: null,
      },
      {
        gameNumber: 2,
        isArmageddon: false,
        whitePlayerId: "B",
        blackPlayerId: "A",
        status: "a_creer",
        result: null,
      },
    ];

    // La série redemande la partie 1 même si des lignes `a_creer` sont déjà en base.
    const evalResult = evaluateSeries(games, "A", "B");
    expect(evalResult.isComplete).toBe(false);
    expect(evalResult.nextAction).toBe("create_game_1");

    // Le créneau 1 est réutilisé (et non ignoré), le créneau 3 n'existe pas encore.
    expect(resolveKnockoutGameSlot(games, 1)).toBe(games[0]);
    expect(resolveKnockoutGameSlot(games, 3)).toBeNull();

    // Un créneau déjà créé, en cours, terminé, annulé ou expiré est bloqué pour éviter les doublons.
    const occupied: SeriesGameRecord[] = [
      { ...games[0]!, status: "creee" },
      { ...games[1]!, status: "terminee", result: "white" },
    ];
    expect(resolveKnockoutGameSlot(occupied, 1)).toBeUndefined();
    expect(resolveKnockoutGameSlot(occupied, 2)).toBeUndefined();
  });

  it("conserve la ligne `a_creer` pour l'Armageddon après reprise", () => {
    const games: SeriesGameRecord[] = [
      {
        gameNumber: 1,
        isArmageddon: false,
        whitePlayerId: "A",
        blackPlayerId: "B",
        status: "terminee",
        result: "white",
      },
      {
        gameNumber: 2,
        isArmageddon: false,
        whitePlayerId: "B",
        blackPlayerId: "A",
        status: "terminee",
        result: "white",
      },
      {
        gameNumber: 3,
        isArmageddon: false,
        whitePlayerId: "A",
        blackPlayerId: "B",
        status: "terminee",
        result: "draw",
      },
      {
        gameNumber: 4,
        isArmageddon: true,
        whitePlayerId: "B",
        blackPlayerId: "A",
        status: "a_creer",
        result: null,
      },
    ];

    expect(evaluateSeries(games, "A", "B").nextAction).toBe("create_armageddon");
    expect(resolveKnockoutGameSlot(games, 4)).toBe(games[3]);
  });
});
