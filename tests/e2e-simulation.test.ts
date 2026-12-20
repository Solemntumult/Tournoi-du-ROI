import { describe, expect, it } from "vitest";
import { buildBracketTree, selectQualifiers } from "@/lib/bracket";
import { drawGroups } from "@/lib/groups";
import { generateRoundRobinSchedule } from "@/lib/round-robin";
import {
  drawArmageddonColors,
  evaluateSeries,
  getSeriesGameColors,
  type SeriesGameRecord,
} from "@/lib/series";
import { computeGroupStandings, type FinishedGroupGame } from "@/lib/standings";
import { createTournamentSchema } from "@/lib/tournament-rules";

interface SimPlayer {
  id: string;
  displayName: string;
  lichessUsernameDisplay: string;
}

function makePlayers(count: number): SimPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    displayName: `Joueur ${i + 1}`,
    lichessUsernameDisplay: `joueur_${i + 1}`,
  }));
}

function createDeterministicRng(seed = 42) {
  let state = seed;
  return (maxExclusive: number) => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state % maxExclusive;
  };
}

function runSimulatedTournament(params: {
  playerCount: number;
  groupCount: number;
  qualifiersPerGroup: number;
  expectedBracketSize: number;
  expectedBestThirds: number;
  seed: number;
  forceFinalArmageddonDraw?: boolean;
}) {
  const {
    playerCount,
    groupCount,
    qualifiersPerGroup,
    expectedBracketSize,
    expectedBestThirds,
    seed,
    forceFinalArmageddonDraw = false,
  } = params;

  const rng = createDeterministicRng(seed);

  // 1. Validation du tournoi
  const configValidation = createTournamentSchema.safeParse({
    name: `Simulation ${playerCount}`,
    playerCount,
    groupCount,
    qualifiersPerGroup,
    clockMinutes: 10,
    clockIncrementSeconds: 5,
    armageddonMinutes: 3,
    armageddonIncrementSeconds: 2,
    roundWindowHours: 48,
    rated: false,
  });
  expect(configValidation.success).toBe(true);

  // 2. Tirage aléatoire des poules
  const allPlayers = makePlayers(playerCount);
  const drawn = drawGroups(allPlayers, groupCount, rng);
  expect(drawn).toHaveLength(groupCount);
  expect(new Set(drawn.flatMap((g) => g.players.map((p) => p.id))).size).toBe(
    playerCount
  );

  // 3. Round-robin + simulation de tous les résultats + classements
  let totalGroupMatches = 0;
  const groupsWithStandings = drawn.map((group) => {
    const groupId = `g-${group.name}`;
    const schedule = generateRoundRobinSchedule(group.players);
    const finishedGames: FinishedGroupGame[] = [];

    for (const round of schedule.rounds) {
      for (const pairing of round.pairings) {
        totalGroupMatches += 1;
        // Joueur avec le plus petit index a un léger avantage simulé mais avec des nulles.
        const idxW = Number.parseInt(pairing.white.id.slice(1), 10);
        const idxB = Number.parseInt(pairing.black.id.slice(1), 10);
        const roll = rng(5);
        const result: "white" | "black" | "draw" =
          roll === 0 ? "draw" : idxW < idxB ? "white" : "black";
        finishedGames.push({
          whitePlayerId: pairing.white.id,
          blackPlayerId: pairing.black.id,
          result,
        });
      }
    }

    const standings = computeGroupStandings(
      group.players.map((p) => ({ ...p, groupId })),
      finishedGames,
      group.name
    );

    // Chaque joueur a joué k - 1 matchs.
    for (const row of standings) {
      expect(row.played).toBe(group.players.length - 1);
      expect(row.points).toBe(row.wins * 3 + row.draws);
    }

    return { id: groupId, name: group.name, standings };
  });

  // 4. Sélection des qualifiés (incluant meilleurs 3e si applicable)
  const selection = selectQualifiers(groupsWithStandings, qualifiersPerGroup);
  expect(selection.targetBracketSize).toBe(expectedBracketSize);
  expect(selection.bestThirdsCount).toBe(expectedBestThirds);
  expect(selection.qualifiers).toHaveLength(expectedBracketSize);

  // 5. Construction et exécution complète de l'arbre final
  const tree = buildBracketTree(selection.qualifiers);
  const winnersByTempId = new Map<string, string>();
  const playersById = new Map(selection.qualifiers.map((q) => [q.playerId, q]));

  // Parcourir dans l'ordre topologique (du premier tour jusqu'à la finale).
  const phaseOrder = ["huitieme", "quart", "demi", "finale"];
  for (const phase of phaseOrder) {
    const phaseMatches = tree.filter((m) => m.phase === phase);
    for (const match of phaseMatches) {
      let playerAId = match.playerA?.playerId ?? null;
      let playerBId = match.playerB?.playerId ?? null;

      if (!playerAId || !playerBId) {
        const feeders = tree.filter((c) => c.nextTempId === match.tempId);
        for (const feeder of feeders) {
          const feederWinner = winnersByTempId.get(feeder.tempId)!;
          if (feeder.nextMatchSlot === "a") playerAId = feederWinner;
          if (feeder.nextMatchSlot === "b") playerBId = feederWinner;
        }
      }

      expect(playerAId).not.toBeNull();
      expect(playerBId).not.toBeNull();

      const seriesGames: SeriesGameRecord[] = [];
      let winnerId: string | null = null;
      let armageddonUsed = false;

      // Simulation de la série de 3 parties avec arrêt anticipé et Armageddon éventuel.
      for (let step = 0; step < 5; step += 1) {
        const evalState = evaluateSeries(seriesGames, playerAId!, playerBId!);
        if (evalState.isComplete) {
          winnerId = evalState.winnerId;
          armageddonUsed = evalState.decidedByArmageddon;
          break;
        }

        if (
          evalState.nextAction === "create_game_1" ||
          evalState.nextAction === "create_game_2" ||
          evalState.nextAction === "create_game_3"
        ) {
          const gameNumber =
            evalState.nextAction === "create_game_1"
              ? 1
              : evalState.nextAction === "create_game_2"
                ? 2
                : 3;
          const colors = getSeriesGameColors(playerAId!, playerBId!, gameNumber);

          let result: "white" | "black" | "draw";
          if (forceFinalArmageddonDraw && phase === "finale") {
            result = "draw";
          } else {
            result = rng(3) === 0 ? "draw" : "white";
          }

          seriesGames.push({
            gameNumber,
            isArmageddon: false,
            ...colors,
            status: "terminee",
            result,
          });
        } else if (evalState.nextAction === "create_armageddon") {
          const colors = drawArmageddonColors(playerAId!, playerBId!, rng);
          const result: "white" | "black" | "draw" =
            forceFinalArmageddonDraw && phase === "finale" ? "draw" : "black";
          seriesGames.push({
            gameNumber: 4,
            isArmageddon: true,
            ...colors,
            status: "terminee",
            result,
          });
        }
      }

      expect(winnerId).not.toBeNull();
      expect(playersById.has(winnerId!)).toBe(true);
      winnersByTempId.set(match.tempId, winnerId!);

      if (forceFinalArmageddonDraw && phase === "finale") {
        expect(armageddonUsed).toBe(true);
        const armaGame = seriesGames.find((g) => g.isArmageddon)!;
        // Nulle à l'Armageddon => victoire des Noirs.
        expect(winnerId).toBe(armaGame.blackPlayerId);
      }
    }
  }

  const finalNode = tree.find((m) => m.phase === "finale")!;
  return {
    totalGroupMatches,
    championId: winnersByTempId.get(finalNode.tempId)!,
    tree,
  };
}

describe("simulation de bout en bout", () => {
  it("exécute un tournoi complet à 8 joueurs (2 poules de 4) avec finale à l'Armageddon", () => {
    const res = runSimulatedTournament({
      playerCount: 8,
      groupCount: 2,
      qualifiersPerGroup: 2,
      expectedBracketSize: 4,
      expectedBestThirds: 0,
      seed: 101,
      forceFinalArmageddonDraw: true,
    });

    expect(res.totalGroupMatches).toBe(12); // 2 * (4*3/2)
    expect(res.tree.filter((m) => m.phase === "demi")).toHaveLength(2);
    expect(res.championId).toBeTruthy();
  });

  it("exécute un tournoi complet à 20 joueurs (4 poules de 5) jusqu'au champion", () => {
    const res = runSimulatedTournament({
      playerCount: 20,
      groupCount: 4,
      qualifiersPerGroup: 2,
      expectedBracketSize: 8,
      expectedBestThirds: 0,
      seed: 202,
    });

    expect(res.totalGroupMatches).toBe(40); // 4 * (5*4/2)
    const quarters = res.tree.filter((m) => m.phase === "quart");
    expect(quarters).toHaveLength(4);
    for (const q of quarters) {
      expect(q.playerA?.groupId).not.toBe(q.playerB?.groupId);
    }
    expect(res.championId).toBeTruthy();
  });

  it("exécute un tournoi à 12 joueurs (3 poules de 4) avec 2 meilleurs troisièmes", () => {
    const res = runSimulatedTournament({
      playerCount: 12,
      groupCount: 3,
      qualifiersPerGroup: 2,
      expectedBracketSize: 8,
      expectedBestThirds: 2,
      seed: 303,
    });

    expect(res.totalGroupMatches).toBe(18); // 3 * (4*3/2)
    expect(res.tree.filter((m) => m.phase === "quart")).toHaveLength(4);
    expect(res.championId).toBeTruthy();
  });

  it("exécute un tournoi à 14 joueurs (2 poules de 7, Q=3 -> 8 qualifiés en quarts)", () => {
    const res = runSimulatedTournament({
      playerCount: 14,
      groupCount: 2,
      qualifiersPerGroup: 3,
      expectedBracketSize: 8,
      expectedBestThirds: 2,
      seed: 404,
    });

    expect(res.totalGroupMatches).toBe(42); // 2 * (7*6/2)
    const quarters = res.tree.filter((m) => m.phase === "quart");
    expect(quarters).toHaveLength(4);
    // Chaque quart croise la poule A et la poule B.
    for (const q of quarters) {
      expect(q.playerA?.groupId).not.toBe(q.playerB?.groupId);
    }
    expect(res.championId).toBeTruthy();
  });

  it("aligne les séries simultanées des 2 poules de 7 (6 matchs par série sur 7 séries)", () => {
    const players = makePlayers(14);
    const drawn = drawGroups(players, 2, createDeterministicRng(7));
    const schedules = drawn.map((g) => generateRoundRobinSchedule(g.players));

    expect(schedules[0]!.totalRounds).toBe(7);
    expect(schedules[1]!.totalRounds).toBe(7);

    for (let round = 1; round <= 7; round += 1) {
      const roundMatchesAllGroups = schedules.flatMap(
        (s) => s.rounds.find((r) => r.round === round)?.pairings ?? []
      );
      expect(roundMatchesAllGroups).toHaveLength(6); // 3 en poule A + 3 en poule B

      // Aucun joueur ne joue deux fois dans la même série simultanée.
      const seen = new Set<string>();
      for (const pairing of roundMatchesAllGroups) {
        expect(seen.has(pairing.white.id)).toBe(false);
        expect(seen.has(pairing.black.id)).toBe(false);
        seen.add(pairing.white.id);
        seen.add(pairing.black.id);
      }
    }
  });
});
