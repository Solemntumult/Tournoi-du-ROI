import { describe, expect, it } from "vitest";
import { generateRoundRobinSchedule } from "@/lib/round-robin";

function makePlayers(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Joueur ${i + 1}`,
  }));
}

describe("calendrier round-robin", () => {
  it("génère exactement k*(k-1)/2 matchs uniques pour une poule paire (k=4)", () => {
    const players = makePlayers(4);
    const schedule = generateRoundRobinSchedule(players);

    expect(schedule.totalRounds).toBe(3);
    expect(schedule.rounds).toHaveLength(3);

    const seenPairs = new Set<string>();
    for (const round of schedule.rounds) {
      expect(round.bye).toBeNull();
      expect(round.pairings).toHaveLength(2);
      const playedThisRound = new Set<string>();
      for (const p of round.pairings) {
        expect(playedThisRound.has(p.white.id)).toBe(false);
        expect(playedThisRound.has(p.black.id)).toBe(false);
        playedThisRound.add(p.white.id);
        playedThisRound.add(p.black.id);

        const key = [p.white.id, p.black.id].sort().join("-");
        seenPairs.add(key);
      }
    }

    expect(seenPairs.size).toBe(6);
  });

  it("gère une poule impaire (k=5) avec un repos par journée et alternance équilibrée", () => {
    const players = makePlayers(5);
    const schedule = generateRoundRobinSchedule(players);

    expect(schedule.totalRounds).toBe(5);
    const byeCounts = new Map<string, number>();
    const whiteCounts = new Map<string, number>();
    const seenPairs = new Set<string>();

    for (const round of schedule.rounds) {
      expect(round.pairings).toHaveLength(2);
      expect(round.bye).not.toBeNull();
      byeCounts.set(round.bye!.id, (byeCounts.get(round.bye!.id) ?? 0) + 1);

      for (const p of round.pairings) {
        whiteCounts.set(p.white.id, (whiteCounts.get(p.white.id) ?? 0) + 1);
        const key = [p.white.id, p.black.id].sort().join("-");
        seenPairs.add(key);
      }
    }

    expect(seenPairs.size).toBe(10);
    for (const player of players) {
      expect(byeCounts.get(player.id)).toBe(1);
      const whites = whiteCounts.get(player.id) ?? 0;
      expect(whites).toBeGreaterThanOrEqual(1);
      expect(whites).toBeLessThanOrEqual(3);
    }
  });

  it("équilibre parfaitement les Blancs et Noirs pour 10 joueurs", () => {
    const players = makePlayers(10);
    const schedule = generateRoundRobinSchedule(players);

    expect(schedule.totalRounds).toBe(9);
    const whiteCounts = new Map<string, number>();
    for (const round of schedule.rounds) {
      for (const p of round.pairings) {
        whiteCounts.set(p.white.id, (whiteCounts.get(p.white.id) ?? 0) + 1);
      }
    }
    for (const player of players) {
      const whites = whiteCounts.get(player.id) ?? 0;
      expect(whites).toBeGreaterThanOrEqual(4);
      expect(whites).toBeLessThanOrEqual(5);
    }
  });
});
