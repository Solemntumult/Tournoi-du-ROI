import { describe, expect, it } from "vitest";
import {
  buildBracketTree,
  buildCrossedFirstRoundPairs,
  getGameActionLabel,
  selectQualifiers,
  type QualifiedSeed,
} from "@/lib/bracket";
import { computeGroupStandings } from "@/lib/standings";

function makeSeed(
  groupName: string,
  groupRank: number,
  isBestThird = false
): QualifiedSeed {
  return {
    playerId: `${groupName}${groupRank}`,
    displayName: `${groupName}${groupRank}`,
    lichessUsernameDisplay: `${groupName}${groupRank}`,
    groupId: `g-${groupName}`,
    groupName,
    groupRank,
    isBestThird,
  };
}

describe("arbre final et placement croisé", () => {
  it("sépare les qualifiés d'une même poule dans des demi-finales opposées (G=2, Q=2)", () => {
    const qualifiers = [
      makeSeed("A", 1),
      makeSeed("A", 2),
      makeSeed("B", 1),
      makeSeed("B", 2),
    ];
    const pairs = buildCrossedFirstRoundPairs(qualifiers);
    expect(pairs).toHaveLength(2);
    expect([pairs[0]![0].playerId, pairs[0]![1].playerId]).toEqual(["A1", "B2"]);
    expect([pairs[1]![0].playerId, pairs[1]![1].playerId]).toEqual(["B1", "A2"]);
  });

  it("construit un arbre de 8 joueurs (4 quarts, 2 demies, 1 finale)", () => {
    const qualifiers = [
      makeSeed("A", 1),
      makeSeed("A", 2),
      makeSeed("B", 1),
      makeSeed("B", 2),
      makeSeed("C", 1),
      makeSeed("C", 2),
      makeSeed("D", 1),
      makeSeed("D", 2),
    ];
    const tree = buildBracketTree(qualifiers);
    expect(tree.filter((m) => m.phase === "quart")).toHaveLength(4);
    expect(tree.filter((m) => m.phase === "demi")).toHaveLength(2);
    expect(tree.filter((m) => m.phase === "finale")).toHaveLength(1);

    // Chaque quart doit opposer des joueurs de poules différentes.
    for (const q of tree.filter((m) => m.phase === "quart")) {
      expect(q.playerA?.groupId).not.toBe(q.playerB?.groupId);
      expect(q.nextTempId).toMatch(/^demi-/);
    }
  });

  it("sélectionne les 2 meilleurs troisièmes pour compléter 3 poules en arbre de 8", () => {
    const makeGroup = (name: string, thirdWins: number) => {
      const players = [1, 2, 3, 4].map((n) => ({
        id: `${name}${n}`,
        displayName: `${name}${n}`,
        lichessUsernameDisplay: `${name}${n}`,
        groupId: `g-${name}`,
      }));
      const games = [
        { whitePlayerId: `${name}1`, blackPlayerId: `${name}2`, result: "white" as const },
        { whitePlayerId: `${name}1`, blackPlayerId: `${name}3`, result: "white" as const },
        { whitePlayerId: `${name}1`, blackPlayerId: `${name}4`, result: "white" as const },
        { whitePlayerId: `${name}2`, blackPlayerId: `${name}3`, result: "white" as const },
        { whitePlayerId: `${name}2`, blackPlayerId: `${name}4`, result: "white" as const },
        {
          whitePlayerId: `${name}3`,
          blackPlayerId: `${name}4`,
          result: thirdWins > 0 ? ("white" as const) : ("draw" as const),
        },
      ];
      return {
        id: `g-${name}`,
        name,
        standings: computeGroupStandings(players, games, name),
      };
    };

    const selected = selectQualifiers(
      [makeGroup("A", 1), makeGroup("B", 0), makeGroup("C", 1)],
      2
    );

    expect(selected.targetBracketSize).toBe(8);
    expect(selected.bestThirdsCount).toBe(2);
    expect(selected.qualifiers).toHaveLength(8);
    const thirds = selected.qualifiers.filter((q) => q.isBestThird);
    expect(thirds.map((t) => t.playerId).sort()).toEqual(["A3", "C3"]);

    const tree = buildBracketTree(selected.qualifiers);
    expect(tree.filter((m) => m.phase === "quart")).toHaveLength(4);
  });
});

describe("libellés de lien des matchs", () => {
  it("affiche Regarder quand le match est en cours et Aller vers sinon", () => {
    expect(getGameActionLabel("poule", "en_cours")).toBe("Regarder le match");
    expect(getGameActionLabel("poule", "creee")).toBe("Aller vers le match");
    expect(getGameActionLabel("demi", "en_cours")).toBe(
      "Regarder la demi-finale"
    );
    expect(getGameActionLabel("demi", "creee")).toBe(
      "Aller vers la demi-finale"
    );
    expect(getGameActionLabel("finale", "en_cours")).toBe("Regarder la finale");
    expect(getGameActionLabel("finale", "creee")).toBe("Aller vers la finale");
    expect(getGameActionLabel("finale", "en_cours", true)).toBe(
      "Regarder l'Armageddon"
    );
  });
});
