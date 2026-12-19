import { describe, expect, it } from "vitest";
import { drawGroups, getGroupName, shufflePlayers } from "@/lib/groups";

describe("nommage des poules", () => {
  it("nomme les poules A, B, C, ... puis AA", () => {
    expect(getGroupName(0)).toBe("A");
    expect(getGroupName(1)).toBe("B");
    expect(getGroupName(3)).toBe("D");
    expect(getGroupName(26)).toBe("AA");
  });
});

describe("tirage aléatoire des poules", () => {
  it("conserve tous les joueurs sans doublon et ne mute pas l'entrée", () => {
    const input = Array.from({ length: 20 }, (_, i) => `P${i + 1}`);
    const snapshot = [...input];
    const shuffled = shufflePlayers(input);

    expect(input).toEqual(snapshot);
    expect(shuffled).toHaveLength(20);
    expect(new Set(shuffled).size).toBe(20);
  });

  it("répartit 20 joueurs en 4 poules de 5 exactement", () => {
    const players = Array.from({ length: 20 }, (_, i) => `P${i + 1}`);
    const groups = drawGroups(players, 4);

    expect(groups.map((g) => g.name)).toEqual(["A", "B", "C", "D"]);
    expect(groups.map((g) => g.players.length)).toEqual([5, 5, 5, 5]);
    const flattened = groups.flatMap((g) => g.players);
    expect(new Set(flattened).size).toBe(20);
  });

  it("répartit équitablement quand N n'est pas divisible par G", () => {
    const players = Array.from({ length: 14 }, (_, i) => `P${i + 1}`);
    const groups = drawGroups(players, 4);

    expect(groups.map((g) => g.players.length)).toEqual([4, 4, 3, 3]);
    expect(new Set(groups.flatMap((g) => g.players)).size).toBe(14);
  });

  it("est déterministe avec un générateur injecté", () => {
    const players = ["A1", "A2", "A3", "A4"];
    const first = drawGroups(players, 2, () => 0);
    const second = drawGroups(players, 2, () => 0);
    expect(first).toEqual(second);
  });

  it("refuse moins de 2 joueurs par poule", () => {
    expect(() => drawGroups(["P1", "P2", "P3"], 2)).toThrow();
  });
});
