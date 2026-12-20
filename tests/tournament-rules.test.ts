import { describe, expect, it } from "vitest";
import {
  computeBracketPlan,
  computeGroupSizes,
  createTournamentSchema,
  estimateGroupStageTiming,
  formatBracketSummary,
  formatDurationMinutes,
  getExtraQualifierLabel,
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

  it("accepte 12 joueurs en 3 poules de 4 avec 2 meilleurs troisièmes (total 8)", () => {
    const result = createTournamentSchema.safeParse({
      ...validBase,
      playerCount: 12,
      groupCount: 3,
      qualifiersPerGroup: 2,
    });
    expect(result.success).toBe(true);

    const plan = computeBracketPlan(12, 3, 2);
    expect(plan).toEqual({
      directQualifiers: 6,
      bestExtraNeeded: 2,
      targetBracketSize: 8,
      valid: true,
      reason: null,
    });
    expect(formatBracketSummary(12, 3, 2)).toContain("2 meilleurs 3e");
  });

  it("accepte 24 joueurs en 6 poules de 4 avec 4 meilleurs troisièmes (total 16)", () => {
    expect(computeBracketPlan(24, 6, 2)).toEqual({
      directQualifiers: 12,
      bestExtraNeeded: 4,
      targetBracketSize: 16,
      valid: true,
      reason: null,
    });
  });

  it("refuse 20 joueurs en 5 poules de 4 (manque de 3e pour atteindre 16)", () => {
    const result = createTournamentSchema.safeParse({
      ...validBase,
      playerCount: 20,
      groupCount: 5,
      qualifiersPerGroup: 2,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(
        result.error.issues.some((i) => i.message.includes("troisièmes"))
      ).toBe(true);
    }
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

  it("répartit équitablement quand N n'est pas divisible par G", () => {
    expect(computeGroupSizes(14, 4)).toEqual([4, 4, 3, 3]);
    expect(getGroupBalanceWarning(14, 4)).toContain("4, 4, 3, 3");
  });

  it("refuse Q supérieur à la taille minimale d'une poule", () => {
    const result = createTournamentSchema.safeParse({
      ...validBase,
      playerCount: 8,
      groupCount: 4,
      qualifiersPerGroup: 4,
    });
    expect(result.success).toBe(false);
  });

  it("accepte une date de début planifiée valide ou vide et refuse une date invalide", () => {
    const withDate = createTournamentSchema.safeParse({
      ...validBase,
      startsAt: "2027-05-02T14:00:00.000Z",
    });
    expect(withDate.success).toBe(true);
    if (withDate.success) {
      expect(withDate.data.startsAt).toBe("2027-05-02T14:00:00.000Z");
    }

    const emptyDate = createTournamentSchema.safeParse({
      ...validBase,
      startsAt: "",
    });
    expect(emptyDate.success).toBe(true);
    if (emptyDate.success) {
      expect(emptyDate.data.startsAt).toBeNull();
    }

    const badDate = createTournamentSchema.safeParse({
      ...validBase,
      startsAt: "pas-une-date",
    });
    expect(badDate.success).toBe(false);
  });

  it("gère 14 joueurs en 2 poules de 7 avec Q=3 (8 qualifiés : 6 directs + 2 meilleurs 4e)", () => {
    const plan = computeBracketPlan(14, 2, 3);
    expect(plan).toEqual({
      directQualifiers: 6,
      bestExtraNeeded: 2,
      targetBracketSize: 8,
      valid: true,
      reason: null,
    });
    expect(getExtraQualifierLabel(2, "short")).toBe("3e");
    expect(getExtraQualifierLabel(2, "plural")).toBe("troisièmes");
    expect(getExtraQualifierLabel(3, "short")).toBe("4e");
    expect(getExtraQualifierLabel(3, "plural")).toBe("4e");
    expect(formatBracketSummary(14, 2, 3)).toContain("2 meilleurs 4e");
  });
});

describe("estimation de durée des vagues simultanées", () => {
  it("calcule exactement la durée max en 10+0 sans incrément", () => {
    expect(formatDurationMinutes(40)).toBe("40 min");
    expect(formatDurationMinutes(100)).toBe("1h40");
    expect(formatDurationMinutes(140)).toBe("2h20");

    // 14 joueurs, 2 poules de 7 (impaires) -> 7 séries × 20 min = 2h20
    expect(estimateGroupStageTiming(14, 2, 10, 0)).toEqual({
      groupSizes: [7, 7],
      maxGroupSize: 7,
      totalRounds: 7,
      matchesPerRound: 6,
      hasByePerRound: true,
      baseMinutesPerRound: 20,
      baseTotalMinutes: 140,
      hasIncrement: false,
      maxDurationLabel: "2h20",
    });

    // 12 joueurs, 2 poules de 6 -> 5 séries × 20 min = 1h40
    expect(estimateGroupStageTiming(12, 2, 10, 0)).toEqual({
      groupSizes: [6, 6],
      maxGroupSize: 6,
      totalRounds: 5,
      matchesPerRound: 6,
      hasByePerRound: false,
      baseMinutesPerRound: 20,
      baseTotalMinutes: 100,
      hasIncrement: false,
      maxDurationLabel: "1h40",
    });

    // 20 joueurs, 4 poules de 5 -> 5 séries × 20 min = 1h40
    expect(estimateGroupStageTiming(20, 4, 10, 0)?.maxDurationLabel).toBe(
      "1h40"
    );

    // Avec incrément
    expect(estimateGroupStageTiming(14, 2, 10, 5)?.maxDurationLabel).toBe(
      "2h20 + incrément"
    );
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
