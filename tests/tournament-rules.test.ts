import { describe, expect, it } from "vitest";
import {
  computeGroupSizes,
  createTournamentSchema,
  getGroupBalanceWarning,
  registerPlayerSchema,
} from "@/lib/tournament-rules";
import { isLichessGameFinished, normalizeLichessResult } from "@/lib/lichess";

const validBase = {
  name: "Tournoi du Roi",
  playerCount: 20,
  groupCount: 2,
  qualifiersPerGroup: 2,
  clockMinutes: 10,
  clockIncrementSeconds: 5,
  armageddonMinutes: 3,
  armageddonIncrementSeconds: 2,
  roundWindowHours: 48,
  rated: false,
};

describe("validation de création de tournoi", () => {
  it("accepte 20 joueurs en 2 poules de 10 avec 2 qualifiés par poule", () => {
    const result = createTournamentSchema.safeParse(validBase);
    expect(result.success).toBe(true);
    expect(getGroupBalanceWarning(20, 2)).toBeNull();
  });

  it("accepte 20 joueurs en 4 poules de 5 avec 2 qualifiés par poule", () => {
    const result = createTournamentSchema.safeParse({
      ...validBase,
      groupCount: 4,
      qualifiersPerGroup: 2,
    });
    expect(result.success).toBe(true);
  });

  it("refuse un nombre impair de joueurs", () => {
    const result = createTournamentSchema.safeParse({
      ...validBase,
      playerCount: 15,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.message.includes("pair"))).toBe(
        true
      );
    }
  });

  it("refuse un produit G x Q qui n'est pas une puissance de 2", () => {
    const result = createTournamentSchema.safeParse({
      ...validBase,
      playerCount: 18,
      groupCount: 3,
      qualifiersPerGroup: 2, // 3 x 2 = 6
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(
        result.error.issues.some((i) => i.message.includes("puissance de 2"))
      ).toBe(true);
    }
  });

  it("répartit équitablement quand N n'est pas divisible par G", () => {
    expect(computeGroupSizes(14, 4)).toEqual([4, 4, 3, 3]);
    expect(getGroupBalanceWarning(14, 4)).toContain("4, 4, 3, 3");
  });

  it("refuse Q supérieur à la taille minimale d'une poule", () => {
    const result = createTournamentSchema.safeParse({
      ...validBase,
      playerCount: 8,
      groupCount: 4,
      qualifiersPerGroup: 4, // minGroupSize = 2
    });
    expect(result.success).toBe(false);
  });
});

describe("validation d'inscription", () => {
  it("accepte un nom affiché et un pseudo Lichess valides", () => {
    const result = registerPlayerSchema.safeParse({
      displayName: "Jean Dupont",
      lichessUsername: "Hako_Kratos",
    });
    expect(result.success).toBe(true);
  });

  it("refuse un pseudo Lichess contenant des espaces ou caractères spéciaux", () => {
    const result = registerPlayerSchema.safeParse({
      displayName: "Jean Dupont",
      lichessUsername: "bad user!",
    });
    expect(result.success).toBe(false);
  });
});

describe("normalisation des résultats Lichess", () => {
  it("considère created et started comme non terminés", () => {
    expect(isLichessGameFinished("created")).toBe(false);
    expect(isLichessGameFinished("started")).toBe(false);
    expect(normalizeLichessResult({ status: "started" })).toBeNull();
  });

  it("convertit correctement victoire et nulle", () => {
    expect(
      normalizeLichessResult({ status: "resign", winner: "white" })
    ).toBe("white");
    expect(
      normalizeLichessResult({ status: "mate", winner: "black" })
    ).toBe("black");
    expect(normalizeLichessResult({ status: "draw" })).toBe("draw");
    expect(normalizeLichessResult({ status: "stalemate" })).toBe("draw");
  });
});
