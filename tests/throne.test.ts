import { describe, expect, it } from "vitest";
import {
  DUEL_REGULAR_GAMES,
  evaluateSeries,
  getSeriesGameColors,
  resolveKnockoutGameSlot,
  type SeriesGameRecord,
} from "@/lib/series";
import {
  pickSampleNonKingPlayer,
  resolveThroneFromEvents,
  type ThroneEventInput,
} from "@/lib/throne";

function makeDuelGame(
  gameNumber: number,
  result: "white" | "black" | "draw",
  isArmageddon = false
): SeriesGameRecord {
  const colors = getSeriesGameColors("king", "challenger", gameNumber);
  return {
    gameNumber,
    isArmageddon,
    whitePlayerId: colors.whitePlayerId,
    blackPlayerId: colors.blackPlayerId,
    status: "terminee",
    result,
  };
}

describe("Duel pour le Trône — série en 6 parties + Armageddon", () => {
  it("alterne équitablement les couleurs sur 6 parties (3 Blancs / 3 Noirs chacun)", () => {
    let kingWhite = 0;
    let challengerWhite = 0;
    for (let g = 1; g <= DUEL_REGULAR_GAMES; g += 1) {
      const c = getSeriesGameColors("king", "challenger", g);
      if (c.whitePlayerId === "king") kingWhite += 1;
      else challengerWhite += 1;
    }
    expect(kingWhite).toBe(3);
    expect(challengerWhite).toBe(3);
  });

  it("déclenche l'arrêt anticipé dès 3,5 points (ex. 3,5 - 0,5 après 4 parties)", () => {
    // G1 (king B) win -> 1-0 ; G2 (chal B) draw -> 1.5-0.5 ; G3 (king B) win -> 2.5-0.5 ; G4 (chal B) black win -> 3.5-0.5
    const games = [
      makeDuelGame(1, "white"),
      makeDuelGame(2, "draw"),
      makeDuelGame(3, "white"),
      makeDuelGame(4, "black"),
    ];
    const res = evaluateSeries(games, "king", "challenger", DUEL_REGULAR_GAMES);
    expect(res.scoreA).toBe(3.5);
    expect(res.scoreB).toBe(0.5);
    expect(res.isComplete).toBe(true);
    expect(res.winnerId).toBe("king");
    expect(res.nextAction).toBe("complete");
  });

  it("continue à 3 - 2 après 5 parties et déclenche l'Armageddon à 3 - 3", () => {
    const after5 = [
      makeDuelGame(1, "white"), // king +1 (1-0)
      makeDuelGame(2, "white"), // chal +1 (1-1)
      makeDuelGame(3, "white"), // king +1 (2-1)
      makeDuelGame(4, "white"), // chal +1 (2-2)
      makeDuelGame(5, "white"), // king +1 (3-2)
    ];
    const res5 = evaluateSeries(after5, "king", "challenger", DUEL_REGULAR_GAMES);
    expect(res5.isComplete).toBe(false);
    expect(res5.nextAction).toBe("create_next_game");
    expect(res5.nextGameNumber).toBe(6);

    const after6 = [...after5, makeDuelGame(6, "white")]; // chal +1 -> 3-3
    const res6 = evaluateSeries(after6, "king", "challenger", DUEL_REGULAR_GAMES);
    expect(res6.scoreA).toBe(3);
    expect(res6.scoreB).toBe(3);
    expect(res6.isComplete).toBe(false);
    expect(res6.nextAction).toBe("create_armageddon");
    expect(res6.nextGameNumber).toBe(7);

    // Armageddon : nulle donne la victoire aux Noirs.
    const withArma: SeriesGameRecord[] = [
      ...after6,
      {
        gameNumber: 7,
        isArmageddon: true,
        whitePlayerId: "king",
        blackPlayerId: "challenger",
        status: "terminee",
        result: "draw",
      },
    ];
    const finalRes = evaluateSeries(
      withArma,
      "king",
      "challenger",
      DUEL_REGULAR_GAMES
    );
    expect(finalRes.isComplete).toBe(true);
    expect(finalRes.decidedByArmageddon).toBe(true);
    expect(finalRes.winnerId).toBe("challenger");
  });

  it("réutilise une ligne `a_creer` après reprise d'un duel (régulière ou Armageddon)", () => {
    const games = [
      makeDuelGame(1, "white"),
      {
        ...makeDuelGame(2, "draw"),
        status: "a_creer" as const,
        result: null,
      },
    ];
    const evalRegular = evaluateSeries(
      games,
      "king",
      "challenger",
      DUEL_REGULAR_GAMES
    );
    expect(evalRegular.nextGameNumber).toBe(2);
    expect(resolveKnockoutGameSlot(games, 2)).toBe(games[1]);
    expect(resolveKnockoutGameSlot(games, 3)).toBeNull();
    expect(resolveKnockoutGameSlot(games, 1)).toBeUndefined();

    const tiedWithPendingArma: SeriesGameRecord[] = [
      makeDuelGame(1, "white"),
      makeDuelGame(2, "white"),
      makeDuelGame(3, "white"),
      makeDuelGame(4, "white"),
      makeDuelGame(5, "white"),
      makeDuelGame(6, "white"),
      {
        gameNumber: 7,
        isArmageddon: true,
        whitePlayerId: "king",
        blackPlayerId: "challenger",
        status: "a_creer",
        result: null,
      },
    ];
    const evalArma = evaluateSeries(
      tiedWithPendingArma,
      "king",
      "challenger",
      DUEL_REGULAR_GAMES
    );
    expect(evalArma.nextAction).toBe("create_armageddon");
    expect(evalArma.nextGameNumber).toBe(7);
    expect(resolveKnockoutGameSlot(tiedWithPendingArma, 7)).toBe(
      tiedWithPendingArma[6]
    );
  });
});

describe("Chronologie du Trône (Tournois + Duels)", () => {
  it("suit les défenses de titre et les passations de couronne", () => {
    const events: ThroneEventInput[] = [
      {
        id: "t-1",
        type: "tournament",
        name: "Tournoi du Roi #1",
        eventUrl: "/t/t-1",
        date: new Date("2027-01-01T20:00:00Z"),
        sourceTournamentId: "t-1",
        winnerDisplayName: "Alice",
        winnerLichessUsername: "alice",
        winnerLichessDisplay: "Alice",
        opponentDisplayName: "Bob",
        scoreLabel: "2 – 1",
      },
      {
        id: "d-1",
        type: "duel",
        name: "Duel #1",
        eventUrl: "/duels/d-1",
        date: new Date("2027-01-31T20:00:00Z"),
        sourceTournamentId: "t-1",
        winnerDisplayName: "Alice",
        winnerLichessUsername: "alice",
        winnerLichessDisplay: "Alice",
        winnerSide: "king",
        opponentDisplayName: "Charlie",
        scoreLabel: "4 – 2",
      },
      {
        id: "d-2",
        type: "duel",
        name: "Duel #2",
        eventUrl: "/duels/d-2",
        date: new Date("2027-02-28T20:00:00Z"),
        sourceTournamentId: "t-1",
        winnerDisplayName: "David",
        winnerLichessUsername: "david",
        winnerLichessDisplay: "David",
        winnerSide: "challenger",
        opponentDisplayName: "Alice",
        scoreLabel: "3,5 – 2,5",
      },
    ];

    const throne = resolveThroneFromEvents(events);
    expect(throne.currentKing?.displayName).toBe("David");
    expect(throne.currentKing?.defensesCount).toBe(0);
    expect(throne.history).toHaveLength(3);
    expect(throne.history[0]!.outcomeLabel).toContain("Nouveau Roi");
    expect(throne.history[1]!.outcomeLabel).toContain("1e défense");
    expect(throne.history[2]!.outcomeLabel).toContain("Tournoi du Roi");
  });

  it("choisit un joueur réel hors Roi en titre pour l'exemple d'inscription", () => {
    const candidates = [
      {
        displayName: "Le Roi",
        lichessUsername: "kinguser",
        lichessUsernameDisplay: "KingUser",
      },
      {
        displayName: "Amina",
        lichessUsername: "amina_epac",
        lichessUsernameDisplay: "Amina_EPAC",
      },
      {
        displayName: "Amina (doublon)",
        lichessUsername: "amina_epac",
        lichessUsernameDisplay: "Amina_EPAC",
      },
      {
        displayName: "Kofi",
        lichessUsername: "kofi_chess",
        lichessUsernameDisplay: "Kofi_Chess",
      },
    ];

    // Index 0 après exclusion du Roi et déduplication -> Amina
    expect(pickSampleNonKingPlayer(candidates, "KingUser", () => 0)).toEqual({
      displayName: "Amina",
      lichessUsernameDisplay: "Amina_EPAC",
    });
    // Index 1 -> Kofi
    expect(pickSampleNonKingPlayer(candidates, "kinguser", () => 1)).toEqual({
      displayName: "Kofi",
      lichessUsernameDisplay: "Kofi_Chess",
    });
    // Si seul le Roi est présent -> null
    expect(pickSampleNonKingPlayer([candidates[0]!], "kinguser")).toBeNull();
  });
});
