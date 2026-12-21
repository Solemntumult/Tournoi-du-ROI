import { describe, expect, it } from "vitest";
import {
  TEMPO_GROUP_BETWEEN_ROUNDS_MS,
  TEMPO_GROUPS_TO_KNOCKOUT_MS,
  TEMPO_KNOCKOUT_BETWEEN_GAMES_MS,
  TEMPO_KNOCKOUT_BETWEEN_ROUNDS_MS,
  computeTempoPlan,
  describeTempoSignature,
  getTempoKey,
  getTempoPrefix,
  parseTempoKey,
  type TempoMatchInput,
} from "@/lib/tempo";
import type { SeriesGameRecord } from "@/lib/series";

function makeGame(
  gameNumber: number,
  whitePlayerId: string,
  blackPlayerId: string,
  result: "white" | "black" | "draw" | null,
  status: SeriesGameRecord["status"] = result ? "terminee" : "creee",
  isArmageddon = false
): SeriesGameRecord {
  return {
    gameNumber,
    isArmageddon,
    whitePlayerId,
    blackPlayerId,
    status,
    result,
  };
}

function groupMatch(
  id: string,
  round: number,
  status: TempoMatchInput["status"]
): TempoMatchInput {
  return {
    id,
    phase: "poule",
    round,
    status,
    playerAId: "a",
    playerBId: "b",
    games: [],
  };
}

function knockoutMatch(params: {
  id: string;
  phase: TempoMatchInput["phase"];
  status: TempoMatchInput["status"];
  playerAId: string | null;
  playerBId: string | null;
  games: SeriesGameRecord[];
}): TempoMatchInput {
  return {
    id: params.id,
    phase: params.phase,
    round: 1,
    status: params.status,
    playerAId: params.playerAId,
    playerBId: params.playerBId,
    games: params.games,
  };
}

describe("tempo — phase de poules", () => {
  it("déclenche une pause de 2 min 30 entre deux journées", () => {
    const plan = computeTempoPlan({
      tournamentStatus: "poules",
      currentGroupRound: 1,
      matches: [
        groupMatch("m1", 1, "termine"),
        groupMatch("m2", 1, "termine"),
        groupMatch("m3", 2, "a_jouer"),
      ],
    });
    expect(plan).toEqual({
      signature: "poule:r1->r2",
      kind: "group_between_rounds",
      durationMs: TEMPO_GROUP_BETWEEN_ROUNDS_MS,
    });
    expect(TEMPO_GROUP_BETWEEN_ROUNDS_MS).toBe(150000);
  });

  it("ne déclenche aucune pause tant que la journée courante n'est pas terminée", () => {
    const plan = computeTempoPlan({
      tournamentStatus: "poules",
      currentGroupRound: 1,
      matches: [
        groupMatch("m1", 1, "termine"),
        groupMatch("m2", 1, "en_cours"),
        groupMatch("m3", 2, "a_jouer"),
      ],
    });
    expect(plan).toBeNull();
  });

  it("déclenche une pause de 5 min après la dernière journée avant la phase finale", () => {
    const plan = computeTempoPlan({
      tournamentStatus: "poules",
      currentGroupRound: 2,
      matches: [
        groupMatch("m1", 1, "termine"),
        groupMatch("m2", 1, "termine"),
        groupMatch("m3", 2, "termine"),
        groupMatch("m4", 2, "termine"),
      ],
    });
    expect(plan).toEqual({
      signature: "poule:vers-finale",
      kind: "groups_to_knockout",
      durationMs: TEMPO_GROUPS_TO_KNOCKOUT_MS,
    });
    expect(TEMPO_GROUPS_TO_KNOCKOUT_MS).toBe(300000);
  });

  it("ne redéclenche pas de pause quand l'arbre final est déjà généré", () => {
    const plan = computeTempoPlan({
      tournamentStatus: "poules",
      currentGroupRound: 2,
      matches: [
        groupMatch("m1", 1, "termine"),
        groupMatch("m2", 1, "termine"),
        groupMatch("m3", 2, "termine"),
        knockoutMatch({
          id: "k1",
          phase: "demi",
          status: "a_jouer",
          playerAId: "a",
          playerBId: "b",
          games: [],
        }),
      ],
    });
    expect(plan).toBeNull();
  });
});

describe("tempo — phase finale", () => {
  // Partie 1 gagnée par A (Blancs).
  const q1Game1 = makeGame(1, "a1", "b1", "white");

  it("déclenche une pause de 1 min avant la partie 2 quand toutes les séries ont fini la partie 1", () => {
    const plan = computeTempoPlan({
      tournamentStatus: "phase_finale",
      currentGroupRound: 0,
      matches: [
        knockoutMatch({
          id: "q1",
          phase: "quart",
          status: "a_jouer",
          playerAId: "a1",
          playerBId: "b1",
          games: [q1Game1],
        }),
        knockoutMatch({
          id: "q2",
          phase: "quart",
          status: "a_jouer",
          playerAId: "a2",
          playerBId: "b2",
          games: [makeGame(1, "a2", "b2", "white")],
        }),
      ],
    });
    expect(plan).toEqual({
      signature: "ko:quart:g2",
      kind: "knockout_between_games",
      durationMs: TEMPO_KNOCKOUT_BETWEEN_GAMES_MS,
    });
    expect(TEMPO_KNOCKOUT_BETWEEN_GAMES_MS).toBe(60000);
  });

  it("ne déclenche pas la pause tant qu'une série de la même vague joue encore", () => {
    const plan = computeTempoPlan({
      tournamentStatus: "phase_finale",
      currentGroupRound: 0,
      matches: [
        knockoutMatch({
          id: "q1",
          phase: "quart",
          status: "a_jouer",
          playerAId: "a1",
          playerBId: "b1",
          games: [q1Game1],
        }),
        knockoutMatch({
          id: "q2",
          phase: "quart",
          status: "en_cours",
          playerAId: "a2",
          playerBId: "b2",
          games: [makeGame(1, "a2", "b2", null, "en_cours")],
        }),
      ],
    });
    expect(plan).toBeNull();
  });

  it("déclenche une pause de 1 min avant la partie 3 après les parties 1 et 2", () => {
    const plan = computeTempoPlan({
      tournamentStatus: "phase_finale",
      currentGroupRound: 0,
      matches: [
        knockoutMatch({
          id: "q1",
          phase: "quart",
          status: "a_jouer",
          playerAId: "a1",
          playerBId: "b1",
          games: [
            makeGame(1, "a1", "b1", "white"),
            makeGame(2, "b1", "a1", "white"), // B gagne la partie 2
          ],
        }),
        // Série terminée 2-0 après la partie 2 : ignorée pour la vague suivante.
        knockoutMatch({
          id: "q2",
          phase: "quart",
          status: "termine",
          playerAId: "a2",
          playerBId: "b2",
          games: [
            makeGame(1, "a2", "b2", "white"),
            makeGame(2, "b2", "a2", "white"),
          ],
        }),
      ],
    });
    expect(plan).toEqual({
      signature: "ko:quart:g3",
      kind: "knockout_between_games",
      durationMs: TEMPO_KNOCKOUT_BETWEEN_GAMES_MS,
    });
  });

  it("ne met jamais de pause avant un Armageddon", () => {
    const plan = computeTempoPlan({
      tournamentStatus: "phase_finale",
      currentGroupRound: 0,
      matches: [
        knockoutMatch({
          id: "q1",
          phase: "quart",
          status: "a_jouer",
          playerAId: "a1",
          playerBId: "b1",
          games: [
            makeGame(1, "a1", "b1", "draw"),
            makeGame(2, "b1", "a1", "draw"),
            makeGame(3, "a1", "b1", "draw"),
          ],
        }),
      ],
    });
    expect(plan).toBeNull();
  });

  it("déclenche une pause de 2 min 30 entre deux tours quand tous les quarts sont terminés", () => {
    const plan = computeTempoPlan({
      tournamentStatus: "phase_finale",
      currentGroupRound: 0,
      matches: [
        knockoutMatch({
          id: "q1",
          phase: "quart",
          status: "termine",
          playerAId: "a1",
          playerBId: "b1",
          games: [
            makeGame(1, "a1", "b1", "white"),
            makeGame(2, "b1", "a1", "white"),
          ],
        }),
        knockoutMatch({
          id: "q2",
          phase: "quart",
          status: "termine",
          playerAId: "a2",
          playerBId: "b2",
          games: [
            makeGame(1, "a2", "b2", "white"),
            makeGame(2, "b2", "a2", "white"),
          ],
        }),
        knockoutMatch({
          id: "d1",
          phase: "demi",
          status: "a_jouer",
          playerAId: "a1",
          playerBId: "a2",
          games: [],
        }),
      ],
    });
    expect(plan).toEqual({
      signature: "ko:demi:debut",
      kind: "knockout_between_rounds",
      durationMs: TEMPO_KNOCKOUT_BETWEEN_ROUNDS_MS,
    });
    expect(TEMPO_KNOCKOUT_BETWEEN_ROUNDS_MS).toBe(150000);
  });

  it("ne redéclenche pas la pause de tour une fois les demi-finales lancées", () => {
    const plan = computeTempoPlan({
      tournamentStatus: "phase_finale",
      currentGroupRound: 0,
      matches: [
        knockoutMatch({
          id: "q1",
          phase: "quart",
          status: "termine",
          playerAId: "a1",
          playerBId: "b1",
          games: [makeGame(1, "a1", "b1", "white")],
        }),
        knockoutMatch({
          id: "q2",
          phase: "quart",
          status: "termine",
          playerAId: "a2",
          playerBId: "b2",
          games: [makeGame(1, "a2", "b2", "white")],
        }),
        knockoutMatch({
          id: "d1",
          phase: "demi",
          status: "a_jouer",
          playerAId: "a1",
          playerBId: "a2",
          games: [makeGame(1, "a1", "a2", null)],
        }),
      ],
    });
    expect(plan).toBeNull();
  });
});

describe("tempo — clés et libellés", () => {
  it("encode et décode les clés de tempo", () => {
    const key = getTempoKey("tid-123", "ko:quart:g2");
    expect(key).toBe("tempo:tid-123:ko:quart:g2");
    expect(key.startsWith(getTempoPrefix("tid-123"))).toBe(true);
    expect(parseTempoKey(key)).toEqual({
      tournamentId: "tid-123",
      signature: "ko:quart:g2",
    });
    expect(parseTempoKey("pause:tid-123")).toBeNull();
  });

  it("produit les libellés d'attente", () => {
    expect(describeTempoSignature("poule:r1->r2")).toEqual({
      kind: "group_between_rounds",
      message: "Les matchs n°2 reprennent dans",
    });
    expect(describeTempoSignature("poule:vers-finale")).toEqual({
      kind: "groups_to_knockout",
      message: "La phase finale reprend dans",
    });
    expect(describeTempoSignature("ko:quart:g2")).toEqual({
      kind: "knockout_between_games",
      message: "Quarts de finale — la partie 2 reprend dans",
    });
    expect(describeTempoSignature("ko:demi:debut")).toEqual({
      kind: "knockout_between_rounds",
      message: "Demi-finales — reprise dans",
    });
  });
});
