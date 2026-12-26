import { Chess } from "chess.js";

export type SourcePlatform = "lichess" | "chesscom" | "pgn";

export interface ParsedGameUrlInfo {
  valid: boolean;
  normalizedUrl: string | null;
  platform: SourcePlatform;
  lichessGameId: string | null;
}

export interface PgnMoveStep {
  fen: string;
  san: string | null;
  moveNumber: number;
  color: "w" | "b" | null;
  from: string | null;
  to: string | null;
}

export interface ParsedPgnTimeline {
  white: string;
  black: string;
  result: "1-0" | "0-1" | "1/2-1/2" | "*";
  event: string | null;
  date: string | null;
  steps: PgnMoveStep[];
}

export type BoardPieceCode =
  | "wp"
  | "wn"
  | "wb"
  | "wr"
  | "wq"
  | "wk"
  | "bp"
  | "bn"
  | "bb"
  | "br"
  | "bq"
  | "bk";

/**
 * Analyse une URL fournie par un membre (Lichess, Chess.com ou autre) en
 * rejetant les protocoles non HTTP(S).
 */
export function parseChessUrlInfo(rawUrl: string | null | undefined): ParsedGameUrlInfo {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return {
      valid: true,
      normalizedUrl: null,
      platform: "pgn",
      lichessGameId: null,
    };
  }

  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return {
        valid: false,
        normalizedUrl: null,
        platform: "pgn",
        lichessGameId: null,
      };
    }

    const host = url.hostname.toLowerCase();
    if (host === "lichess.org" || host.endsWith(".lichess.org")) {
      const segments = url.pathname.split("/").filter(Boolean);
      let candidateId: string | null = null;
      for (const seg of segments) {
        if (seg === "embed" || seg === "game" || seg === "export") continue;
        if (/^[a-zA-Z0-9]{8,12}$/.test(seg)) {
          candidateId = seg.slice(0, 8);
          break;
        }
      }
      return {
        valid: true,
        normalizedUrl: url.toString(),
        platform: "lichess",
        lichessGameId: candidateId,
      };
    }

    if (host === "chess.com" || host.endsWith(".chess.com")) {
      return {
        valid: true,
        normalizedUrl: url.toString(),
        platform: "chesscom",
        lichessGameId: null,
      };
    }

    return {
      valid: true,
      normalizedUrl: url.toString(),
      platform: "pgn",
      lichessGameId: null,
    };
  } catch {
    return {
      valid: false,
      normalizedUrl: null,
      platform: "pgn",
      lichessGameId: null,
    };
  }
}

/**
 * Récupère le PGN brut d'une partie publique Lichess.
 */
export async function fetchLichessGamePgn(gameId: string): Promise<string | null> {
  if (!/^[a-zA-Z0-9]{8}$/.test(gameId)) return null;
  try {
    const res = await fetch(
      `https://lichess.org/game/export/${gameId}?clocks=false&evals=false&opening=false`,
      {
        headers: { Accept: "application/x-chess-pgn" },
        cache: "no-store",
      }
    );
    if (!res.ok) return null;
    const text = (await res.text()).trim();
    return text.length > 0 ? text : null;
  } catch {
    return null;
  }
}

function normalizeResultTag(raw: string | undefined): "1-0" | "0-1" | "1/2-1/2" | "*" {
  if (raw === "1-0" || raw === "0-1" || raw === "1/2-1/2") return raw;
  return "*";
}

/**
 * Parse un PGN valide et reconstruit la liste complète des positions coup par coup.
 */
export function parsePgnTimeline(rawPgn: string): ParsedPgnTimeline | null {
  const trimmed = rawPgn.trim();
  if (!trimmed) return null;

  try {
    const fullGame = new Chess();
    fullGame.loadPgn(trimmed, { strict: false });

    const headers = fullGame.getHeaders();
    const history = fullGame.history({ verbose: true });
    if (history.length === 0 && !headers.FEN) {
      return null;
    }

    const replay = headers.FEN ? new Chess(headers.FEN) : new Chess();
    const steps: PgnMoveStep[] = [
      {
        fen: replay.fen(),
        san: null,
        moveNumber: 0,
        color: null,
        from: null,
        to: null,
      },
    ];

    for (let index = 0; index < history.length; index += 1) {
      const move = history[index];
      replay.move(move.san);
      steps.push({
        fen: replay.fen(),
        san: move.san,
        moveNumber: Math.floor(index / 2) + 1,
        color: move.color,
        from: move.from,
        to: move.to,
      });
    }

    return {
      white: headers.White?.trim() || "Blancs",
      black: headers.Black?.trim() || "Noirs",
      result: normalizeResultTag(headers.Result),
      event:
        headers.Event && headers.Event !== "?" ? headers.Event.trim() : null,
      date: headers.Date && headers.Date !== "????.??.??" ? headers.Date.trim() : null,
      steps,
    };
  } catch {
    return null;
  }
}

/**
 * Convertit la partie échiquier d'une chaîne FEN en grille 8×8 (rang 8 -> rang 1).
 */
export function boardMatrixFromFen(fen: string): (BoardPieceCode | null)[][] {
  const placement = fen.split(" ")[0] ?? "";
  const ranks = placement.split("/");
  const matrix: (BoardPieceCode | null)[][] = [];

  for (let r = 0; r < 8; r += 1) {
    const row: (BoardPieceCode | null)[] = [];
    const rankStr = ranks[r] ?? "";
    for (const ch of rankStr) {
      const emptyCount = Number.parseInt(ch, 10);
      if (Number.isFinite(emptyCount) && emptyCount >= 1 && emptyCount <= 8) {
        for (let k = 0; k < emptyCount; k += 1) {
          row.push(null);
        }
      } else {
        const lower = ch.toLowerCase();
        if ("pnbrqk".includes(lower)) {
          const color = ch === ch.toUpperCase() ? "w" : "b";
          row.push(`${color}${lower}` as BoardPieceCode);
        }
      }
    }
    while (row.length < 8) {
      row.push(null);
    }
    matrix.push(row.slice(0, 8));
  }

  while (matrix.length < 8) {
    matrix.push(Array.from({ length: 8 }, () => null));
  }

  return matrix;
}
