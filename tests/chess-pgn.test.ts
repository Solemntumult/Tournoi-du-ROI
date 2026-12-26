import { describe, expect, it } from "vitest";
import {
  boardMatrixFromFen,
  parseChessUrlInfo,
  parsePgnTimeline,
} from "../lib/chess-pgn";

describe("parseChessUrlInfo", () => {
  it("détecte Lichess et extrait l'identifiant de partie", () => {
    const info = parseChessUrlInfo("https://lichess.org/AbCdEf12/black");
    expect(info.valid).toBe(true);
    expect(info.platform).toBe("lichess");
    expect(info.lichessGameId).toBe("AbCdEf12");
  });

  it("détecte Chess.com", () => {
    const info = parseChessUrlInfo("https://www.chess.com/game/live/123456789");
    expect(info.valid).toBe(true);
    expect(info.platform).toBe("chesscom");
    expect(info.lichessGameId).toBeNull();
  });

  it("rejette les URL dangereuses non HTTP(S)", () => {
    const info = parseChessUrlInfo("javascript:alert(1)");
    expect(info.valid).toBe(false);
  });
});

describe("parsePgnTimeline & boardMatrixFromFen", () => {
  it("reconstruit la chronologie complète avec roque et en-têtes", () => {
    const pgn = `[Event "Tournoi du Roi EPAC"]
[White "Alice"]
[Black "Bob"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 1-0`;

    const parsed = parsePgnTimeline(pgn);
    expect(parsed).not.toBeNull();
    expect(parsed?.white).toBe("Alice");
    expect(parsed?.black).toBe("Bob");
    expect(parsed?.result).toBe("1-0");
    expect(parsed?.event).toBe("Tournoi du Roi EPAC");
    expect(parsed?.steps.length).toBe(11); // position initiale + 10 demi-coups
    expect(parsed?.steps[9]?.san).toBe("O-O");

    const finalBoard = boardMatrixFromFen(parsed!.steps[10].fen);
    expect(finalBoard).toHaveLength(8);
    expect(finalBoard[7][6]).toBe("wk"); // Roi blanc roqué en g1
    expect(finalBoard[7][5]).toBe("wr"); // Tour blanche en f1
  });

  it("rejette un PGN invalide ou vide", () => {
    expect(parsePgnTimeline("")).toBeNull();
    expect(parsePgnTimeline("1. Zz9 InvalidMove")).toBeNull();
  });
});
