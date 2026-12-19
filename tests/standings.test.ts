import { describe, expect, it } from "vitest";
import {
  computeGroupStandings,
  hasBlockingQualificationTie,
  rankBestThirds,
  type StandingPlayer,
} from "@/lib/standings";

const players: StandingPlayer[] = [
  { id: "a", displayName: "Alice", lichessUsernameDisplay: "alice", groupId: "g1" },
  { id: "b", displayName: "Bob", lichessUsernameDisplay: "bob", groupId: "g1" },
  { id: "c", displayName: "Claire", lichessUsernameDisplay: "claire", groupId: "g1" },
  { id: "d", displayName: "David", lichessUsernameDisplay: "david", groupId: "g1" },
];

describe("classement de poule (barème 3 / 1 / 0)", () => {
  it("calcule les points et départage par confrontation directe", () => {
    // Alice et Bob finissent tous deux à 6 points, mais Bob a battu Alice.
    const standings = computeGroupStandings(players, [
      { whitePlayerId: "a", blackPlayerId: "b", result: "black" }, // B bat A
      { whitePlayerId: "a", blackPlayerId: "c", result: "white" }, // A bat C
      { whitePlayerId: "a", blackPlayerId: "d", result: "white" }, // A bat D
      { whitePlayerId: "b", blackPlayerId: "c", result: "white" }, // B bat C
      { whitePlayerId: "b", blackPlayerId: "d", result: "black" }, // D bat B
      { whitePlayerId: "c", blackPlayerId: "d", result: "white" }, // C bat D
    ]);

    expect(standings[0]?.playerId).toBe("b");
    expect(standings[0]?.points).toBe(6);
    expect(standings[1]?.playerId).toBe("a");
    expect(standings[1]?.points).toBe(6);
    expect(standings[0]?.needsTiebreakDecision).toBe(false);
  });

  it("départage par nombre de victoires quand la confrontation directe est nulle", () => {
    // Alice: 1V 1N 1D = 4 pts ; Bob: 0V 4? non, avec 3 matchs :
    // Alice bat C, nul vs B, perd vs D => 4 pts (1V, 1N, 1D)
    // Bob nul vs A, nul vs C, nul vs D => 3 pts (donc ajoutons un 3e cas symétrique)
    const standings = computeGroupStandings(players, [
      { whitePlayerId: "a", blackPlayerId: "b", result: "draw" },
      { whitePlayerId: "a", blackPlayerId: "c", result: "white" }, // A: 1V 1N
      { whitePlayerId: "b", blackPlayerId: "c", result: "draw" },
      { whitePlayerId: "b", blackPlayerId: "d", result: "draw" }, // B: 0V 3N = 3
      { whitePlayerId: "a", blackPlayerId: "d", result: "draw" }, // A: 1V 2N = 5
      { whitePlayerId: "c", blackPlayerId: "d", result: "draw" },
    ]);

    expect(standings[0]?.playerId).toBe("a");
    expect(standings[0]?.points).toBe(5);
    expect(standings[1]?.playerId).toBe("b");
    expect(standings[1]?.points).toBe(3);
  });

  it("signale une égalité nécessitant une décision de l'organisateur", () => {
    const standings = computeGroupStandings(players.slice(0, 2), [
      { whitePlayerId: "a", blackPlayerId: "b", result: "draw" },
    ]);

    expect(standings[0]?.points).toBe(1);
    expect(standings[1]?.points).toBe(1);
    expect(standings[0]?.needsTiebreakDecision).toBe(true);
    expect(standings[1]?.needsTiebreakDecision).toBe(true);
  });
});

describe("classement des meilleurs troisièmes", () => {
  it("classe les troisièmes selon points par match puis points et victoires", () => {
    const groupA = computeGroupStandings(
      [
        { id: "a1", displayName: "A1", lichessUsernameDisplay: "a1", groupId: "gA" },
        { id: "a2", displayName: "A2", lichessUsernameDisplay: "a2", groupId: "gA" },
        { id: "a3", displayName: "A3", lichessUsernameDisplay: "a3", groupId: "gA" },
        { id: "a4", displayName: "A4", lichessUsernameDisplay: "a4", groupId: "gA" },
      ],
      [
        { whitePlayerId: "a1", blackPlayerId: "a2", result: "white" },
        { whitePlayerId: "a1", blackPlayerId: "a3", result: "white" },
        { whitePlayerId: "a1", blackPlayerId: "a4", result: "white" },
        { whitePlayerId: "a2", blackPlayerId: "a3", result: "white" },
        { whitePlayerId: "a2", blackPlayerId: "a4", result: "white" },
        { whitePlayerId: "a3", blackPlayerId: "a4", result: "white" }, // A3: 3 pts / 3 = 1.0
      ],
      "A"
    );

    const groupB = computeGroupStandings(
      [
        { id: "b1", displayName: "B1", lichessUsernameDisplay: "b1", groupId: "gB" },
        { id: "b2", displayName: "B2", lichessUsernameDisplay: "b2", groupId: "gB" },
        { id: "b3", displayName: "B3", lichessUsernameDisplay: "b3", groupId: "gB" },
        { id: "b4", displayName: "B4", lichessUsernameDisplay: "b4", groupId: "gB" },
      ],
      [
        { whitePlayerId: "b1", blackPlayerId: "b2", result: "white" },
        { whitePlayerId: "b1", blackPlayerId: "b3", result: "white" },
        { whitePlayerId: "b1", blackPlayerId: "b4", result: "white" },
        { whitePlayerId: "b2", blackPlayerId: "b3", result: "white" },
        { whitePlayerId: "b2", blackPlayerId: "b4", result: "white" },
        { whitePlayerId: "b3", blackPlayerId: "b4", result: "draw" }, // B3: 1 pt / 3
      ],
      "B"
    );

    const groupC = computeGroupStandings(
      [
        { id: "c1", displayName: "C1", lichessUsernameDisplay: "c1", groupId: "gC" },
        { id: "c2", displayName: "C2", lichessUsernameDisplay: "c2", groupId: "gC" },
        { id: "c3", displayName: "C3", lichessUsernameDisplay: "c3", groupId: "gC" },
        { id: "c4", displayName: "C4", lichessUsernameDisplay: "c4", groupId: "gC" },
      ],
      [
        { whitePlayerId: "c1", blackPlayerId: "c2", result: "white" },
        { whitePlayerId: "c1", blackPlayerId: "c3", result: "white" },
        { whitePlayerId: "c1", blackPlayerId: "c4", result: "white" },
        { whitePlayerId: "c2", blackPlayerId: "c3", result: "draw" },
        { whitePlayerId: "c2", blackPlayerId: "c4", result: "white" },
        { whitePlayerId: "c3", blackPlayerId: "c4", result: "white" }, // C3: 4 pts / 3
      ],
      "C"
    );

    const best = rankBestThirds([groupA, groupB, groupC], 2);
    expect(best.map((r) => r.playerId)).toEqual(["c3", "a3", "b3"]);
  });
});

describe("détection d'égalité bloquante à la qualification", () => {
  it("détecte une égalité parfaite entre la 2e et la 3e place d'une poule", () => {
    // Tout le monde fait nulle : égalité parfaite entre Q=2 et Q+1=3
    const group = computeGroupStandings(players, [
      { whitePlayerId: "a", blackPlayerId: "b", result: "draw" },
      { whitePlayerId: "a", blackPlayerId: "c", result: "draw" },
      { whitePlayerId: "a", blackPlayerId: "d", result: "draw" },
      { whitePlayerId: "b", blackPlayerId: "c", result: "draw" },
      { whitePlayerId: "b", blackPlayerId: "d", result: "draw" },
      { whitePlayerId: "c", blackPlayerId: "d", result: "draw" },
    ]);

    expect(hasBlockingQualificationTie([group], 2, 0)).toBe(true);
  });

  it("autorise le lancement automatique quand les 2 premiers sont clairement détachés", () => {
    const group = computeGroupStandings(players, [
      { whitePlayerId: "a", blackPlayerId: "b", result: "white" },
      { whitePlayerId: "a", blackPlayerId: "c", result: "white" },
      { whitePlayerId: "a", blackPlayerId: "d", result: "white" },
      { whitePlayerId: "b", blackPlayerId: "c", result: "white" },
      { whitePlayerId: "b", blackPlayerId: "d", result: "white" },
      { whitePlayerId: "c", blackPlayerId: "d", result: "draw" }, // C et D à égalité mais 3e/4e
    ]);

    expect(hasBlockingQualificationTie([group], 2, 0)).toBe(false);
  });
});
