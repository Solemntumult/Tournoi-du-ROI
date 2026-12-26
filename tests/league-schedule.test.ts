import { describe, expect, it } from "vitest";
import {
  computeLeagueStandings,
  createLeagueSchema,
  generateDoubleRoundRobinSchedule,
  getDoubleRoundRobinTotalRounds,
  getMaxPlayersForRounds,
  hasLeagueFirstPlaceTie,
  isLeagueRoundComplete,
  planLeagueScheduleDates,
} from "@/lib/league-schedule";

const makePlayers = (count: number) =>
  Array.from({ length: count }, (_, idx) => ({
    id: `p-${idx + 1}`,
    displayName: `Joueur ${idx + 1}`,
    lichessUsernameDisplay: `Player${idx + 1}`,
  }));

describe("Ligue des Challengers — calendrier aller-retour", () => {
  it("génère exactement N*(N-1) matchs aller-retour avec couleurs inversées au retour", () => {
    const players = makePlayers(6);
    const schedule = generateDoubleRoundRobinSchedule(players);

    expect(getDoubleRoundRobinTotalRounds(6)).toBe(10);
    expect(schedule.totalRounds).toBe(10);
    expect(schedule.firstLegRounds).toBe(5);
    expect(schedule.rounds).toHaveLength(10);

    // Chaque paire (A, B) apparaît exactement une fois A Blanc / B Noir et une fois B Blanc / A Noir.
    const directedPairs = new Set<string>();
    const whiteCounts = new Map<string, number>();

    for (const r of schedule.rounds) {
      expect(r.bye).toBeNull();
      expect(r.pairings).toHaveLength(3);
      for (const p of r.pairings) {
        const key = `${p.white.id}->${p.black.id}`;
        expect(directedPairs.has(key)).toBe(false);
        directedPairs.add(key);
        whiteCounts.set(p.white.id, (whiteCounts.get(p.white.id) ?? 0) + 1);
      }
    }

    expect(directedPairs.size).toBe(6 * 5);
    for (const p of players) {
      expect(whiteCounts.get(p.id)).toBe(5);
    }
  });

  it("gère un nombre impair de joueurs avec repos équilibré", () => {
    const players = makePlayers(5);
    const schedule = generateDoubleRoundRobinSchedule(players);

    expect(schedule.totalRounds).toBe(10);
    const byeCounts = new Map<string, number>();
    for (const r of schedule.rounds) {
      expect(r.pairings).toHaveLength(2);
      expect(r.bye).not.toBeNull();
      if (r.bye) {
        byeCounts.set(r.bye.id, (byeCounts.get(r.bye.id) ?? 0) + 1);
      }
    }
    for (const p of players) {
      expect(byeCounts.get(p.id)).toBe(2);
    }
  });

  it("planifie toutes les journées dans le mois selon les jours de la semaine et l'heure officielle", () => {
    const startsAt = new Date("2027-01-01T00:00:00.000Z");
    const endsAt = new Date("2027-01-31T23:59:00.000Z");

    // 8 joueurs = 14 journées. Mercredi (3), Vendredi (5), Dimanche (0) = ~13-14 jours sur janvier.
    const plan = planLeagueScheduleDates({
      playerCount: 8,
      startsAt,
      endsAt,
      matchDays: [3, 5, 0],
      matchTimeHour: 20,
      matchTimeMinute: 0,
      timezoneOffsetMinutes: -60,
      allowDoubleHeader: true,
      gracePeriodMinutes: 15,
      roundWindowHours: 24,
    });

    expect(plan.valid).toBe(true);
    expect(plan.totalRounds).toBe(14);
    expect(plan.slots).toHaveLength(14);

    for (let i = 0; i < plan.slots.length; i += 1) {
      const slot = plan.slots[i]!;
      expect(slot.roundNumber).toBe(i + 1);
      expect(slot.opensAt.getTime()).toBeLessThanOrEqual(
        slot.scheduledAt.getTime()
      );
      expect(slot.graceEndsAt.getTime() - slot.scheduledAt.getTime()).toBe(
        15 * 60_000
      );
      expect(slot.closesAt.getTime() - slot.scheduledAt.getTime()).toBe(
        24 * 3_600_000
      );
      if (i > 0) {
        expect(slot.scheduledAt.getTime()).toBeGreaterThan(
          plan.slots[i - 1]!.scheduledAt.getTime()
        );
      }
    }
  });

  it("refuse un calendrier impossible si trop peu de jours et double-header désactivé", () => {
    const plan = planLeagueScheduleDates({
      playerCount: 10, // 18 journées
      startsAt: new Date("2027-01-01T00:00:00.000Z"),
      endsAt: new Date("2027-01-31T23:59:00.000Z"),
      matchDays: [0], // Dimanche uniquement (~4-5 dimanches)
      matchTimeHour: 20,
      matchTimeMinute: 0,
      timezoneOffsetMinutes: -60,
      allowDoubleHeader: false,
      gracePeriodMinutes: 15,
      roundWindowHours: 24,
    });

    expect(plan.valid).toBe(false);
    expect(plan.reason).toBeTruthy();
  });

  it("calcule le classement 3/1/0 et détecte une égalité bloquante pour la 1re place", () => {
    const players = makePlayers(3);
    const standings = computeLeagueStandings(players, [
      { whitePlayerId: "p-1", blackPlayerId: "p-2", result: "white" },
      { whitePlayerId: "p-2", blackPlayerId: "p-1", result: "white" },
      { whitePlayerId: "p-1", blackPlayerId: "p-3", result: "white" },
      { whitePlayerId: "p-3", blackPlayerId: "p-1", result: "black" },
      { whitePlayerId: "p-2", blackPlayerId: "p-3", result: "white" },
      { whitePlayerId: "p-3", blackPlayerId: "p-2", result: "black" },
    ]);

    // p-1 et p-2 ont tous deux 9 pts, 3V/0N/1D et 1-1 en confrontation directe.
    expect(standings[0]!.points).toBe(9);
    expect(standings[1]!.points).toBe(9);
    expect(hasLeagueFirstPlaceTie(standings)).toBe(true);
  });

  it("valide le schéma Zod de création d'une ligue sans nombre fixe de joueurs", () => {
    const valid = createLeagueSchema.safeParse({
      name: "Ligue Janvier 2027",
      clockMinutes: 10,
      clockIncrementSeconds: 5,
      rated: false,
      registrationClosesAt: "2027-01-01T18:00:00.000Z",
      startsAt: "2027-01-02T08:00:00.000Z",
      endsAt: "2027-01-31T23:59:00.000Z",
      matchDays: [3, 5, 0],
      matchTimeHour: 20,
      matchTimeMinute: 0,
      timezoneOffsetMinutes: -60,
      allowDoubleHeader: true,
      gracePeriodMinutes: 15,
      roundWindowHours: 24,
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.maxPlayers).toBe(0);
    }

    const tooLong = createLeagueSchema.safeParse({
      name: "Ligue Trop Longue",
      clockMinutes: 10,
      clockIncrementSeconds: 5,
      registrationClosesAt: "2027-01-01T18:00:00.000Z",
      startsAt: "2027-01-02T08:00:00.000Z",
      endsAt: "2027-03-15T23:59:00.000Z",
      matchDays: [3, 5, 0],
    });
    expect(tooLong.success).toBe(false);
  });

  it("calcule la capacité maximale de joueurs et gère 7 inscrits en aller-retour", () => {
    expect(getMaxPlayersForRounds(0)).toBe(0);
    expect(getMaxPlayersForRounds(6)).toBe(4);
    expect(getMaxPlayersForRounds(10)).toBe(6);
    expect(getMaxPlayersForRounds(12)).toBe(6); // 7 joueurs nécessitent 14 journées
    expect(getMaxPlayersForRounds(14)).toBe(8); // 8 joueurs nécessitent aussi 14 journées
    expect(getMaxPlayersForRounds(26)).toBe(14);

    const seven = makePlayers(7);
    const schedule = generateDoubleRoundRobinSchedule(seven);
    expect(schedule.totalRounds).toBe(14);
    expect(schedule.rounds.every((r) => r.pairings.length === 3 && r.bye !== null)).toBe(true);
  });

  it("ne considère pas une journée terminée tant qu'un match est expiré", () => {
    expect(isLeagueRoundComplete(["terminee", "terminee", "annulee"])).toBe(true);
    expect(isLeagueRoundComplete(["terminee", "expiree"])).toBe(false);
    expect(isLeagueRoundComplete(["terminee", "a_creer"])).toBe(false);
    expect(isLeagueRoundComplete(["terminee", "creee"])).toBe(false);
    expect(isLeagueRoundComplete(["terminee", "en_cours"])).toBe(false);
  });
});
