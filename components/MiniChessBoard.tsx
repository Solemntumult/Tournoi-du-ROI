"use client";

import { useEffect, useId, useMemo, useState } from "react";
import {
  boardMatrixFromFen,
  parsePgnTimeline,
  type BoardPieceCode,
} from "@/lib/chess-pgn";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

// Garde la trace du dernier échiquier survolé ou activé afin que les flèches
// clavier fonctionnent intuitivement sans obliger un clic préalable.
let activeBoardId: string | null = null;
const mountedBoards: string[] = [];

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

function PieceSvg({ code }: { code: BoardPieceCode }) {
  const isWhite = code[0] === "w";
  const piece = code[1];
  const fill = isWhite ? "#ffffff" : "#1c2432";
  const stroke = isWhite ? "#1c2432" : "#0f141d";
  const detail = isWhite ? "#1c2432" : "#e9e3d5";

  switch (piece) {
    case "p":
      return (
        <svg viewBox="0 0 45 45" className="h-[82%] w-[82%]" aria-hidden="true">
          <path
            d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
      );
    case "r":
      return (
        <svg viewBox="0 0 45 45" className="h-[84%] w-[84%]" aria-hidden="true">
          <g
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
            <path d="M34 14l-3 3H14l-3-3" />
            <path d="M31 17v12.5H14V17" />
            <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
            <path d="M11 14h23" fill="none" stroke={detail} strokeWidth="1.3" />
          </g>
        </svg>
      );
    case "n":
      return (
        <svg viewBox="0 0 45 45" className="h-[84%] w-[84%]" aria-hidden="true">
          <g
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
            <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
            <circle cx="15" cy="15.5" r="1.2" fill={detail} stroke="none" />
          </g>
        </svg>
      );
    case "b":
      return (
        <svg viewBox="0 0 45 45" className="h-[84%] w-[84%]" aria-hidden="true">
          <g
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
            <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
            <circle cx="22.5" cy="8" r="2.5" />
            <path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" fill="none" stroke={detail} strokeWidth="1.4" />
          </g>
        </svg>
      );
    case "q":
      return (
        <svg viewBox="0 0 45 45" className="h-[86%] w-[86%]" aria-hidden="true">
          <g
            fill={fill}
            stroke={stroke}
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="6" cy="12" r="2.5" />
            <circle cx="14" cy="9" r="2.5" />
            <circle cx="22.5" cy="8" r="2.5" />
            <circle cx="31" cy="9" r="2.5" />
            <circle cx="39" cy="12" r="2.5" />
            <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
            <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
            <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke={detail} strokeWidth="1.3" />
          </g>
        </svg>
      );
    case "k":
      return (
        <svg viewBox="0 0 45 45" className="h-[86%] w-[86%]" aria-hidden="true">
          <g
            fill={fill}
            stroke={stroke}
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M22.5 11.63V6M20 8h5" fill="none" stroke={stroke} strokeWidth="2.2" />
            <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
            <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
            <path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0" fill="none" stroke={detail} strokeWidth="1.3" />
          </g>
        </svg>
      );
  }
}

export function MiniChessBoard({
  pgn,
  compact = false,
}: {
  pgn: string;
  compact?: boolean;
}) {
  const boardId = useId();
  const timeline = useMemo(() => parsePgnTimeline(pgn), [pgn]);
  const [stepIndex, setStepIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const totalMoves = timeline ? timeline.steps.length - 1 : 0;

  useEffect(() => {
    mountedBoards.push(boardId);
    if (!activeBoardId) {
      activeBoardId = boardId;
    }

    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableElement(e.target)) return;

      const targetId = activeBoardId ?? mountedBoards[0] ?? null;
      if (targetId !== boardId || totalMoves <= 0) return;

      const key = e.key;
      const lower = key.toLowerCase();

      if (key === "ArrowLeft" || lower === "k") {
        e.preventDefault();
        setStepIndex((i) => Math.max(0, i - 1));
      } else if (key === "ArrowRight" || lower === "j") {
        e.preventDefault();
        setStepIndex((i) => Math.min(totalMoves, i + 1));
      } else if (key === "ArrowUp" || key === "Home") {
        e.preventDefault();
        setStepIndex(0);
      } else if (key === "ArrowDown" || key === "End") {
        e.preventDefault();
        setStepIndex(totalMoves);
      } else if (lower === "f" || lower === "x") {
        e.preventDefault();
        setFlipped((f) => !f);
      }
    };

    window.addEventListener("keydown", onWindowKeyDown);
    return () => {
      window.removeEventListener("keydown", onWindowKeyDown);
      const idx = mountedBoards.indexOf(boardId);
      if (idx >= 0) mountedBoards.splice(idx, 1);
      if (activeBoardId === boardId) {
        activeBoardId = mountedBoards[0] ?? null;
      }
    };
  }, [boardId, totalMoves]);

  if (!timeline) {
    return (
      <p className="tdr-note tdr-note-ko text-xs text-center">
        PGN non reconnu — impossible d&apos;afficher l&apos;échiquier.
      </p>
    );
  }

  const safeIndex = Math.min(Math.max(stepIndex, 0), totalMoves);
  const currentStep = timeline.steps[safeIndex];
  const matrix = boardMatrixFromFen(currentStep.fen);

  const rankOrder = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const fileOrder = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  const movePairs: Array<{
    moveNumber: number;
    white?: { san: string; idx: number };
    black?: { san: string; idx: number };
  }> = [];

  for (let i = 1; i < timeline.steps.length; i += 1) {
    const s = timeline.steps[i];
    if (!s.san) continue;
    if (s.color === "w" || movePairs.length === 0) {
      movePairs.push({
        moveNumber: s.moveNumber,
        ...(s.color === "w"
          ? { white: { san: s.san, idx: i } }
          : { black: { san: s.san, idx: i } }),
      });
    } else {
      movePairs[movePairs.length - 1].black = { san: s.san, idx: i };
    }
  }

  const topName = flipped ? timeline.white : timeline.black;
  const bottomName = flipped ? timeline.black : timeline.white;

  return (
    <div
      tabIndex={0}
      onPointerEnter={() => {
        activeBoardId = boardId;
      }}
      onFocus={() => {
        activeBoardId = boardId;
      }}
      onClick={() => {
        activeBoardId = boardId;
      }}
      className="mx-auto w-full max-w-2xl space-y-4 focus:outline-none"
    >
      {/* Échiquier centré et équilibré */}
      <div
        className={`mx-auto flex flex-col items-center space-y-2 ${
          compact ? "max-w-[280px]" : "max-w-[340px]"
        }`}
      >
        <div className="flex w-full items-center justify-between px-0.5 text-xs font-semibold text-ink-secondary">
          <span className="truncate">{topName}</span>
          <span className="text-[11px] font-medium text-ink-muted tabular-nums">
            {timeline.result}
          </span>
        </div>

        <div className="aspect-square w-full overflow-hidden rounded-[12px] border border-line-strong bg-card shadow-[0_12px_30px_rgba(26,30,38,0.09)] select-none">
          <div className="grid h-full w-full grid-cols-8 grid-rows-8">
            {rankOrder.map((rIdx, visualRow) =>
              fileOrder.map((fIdx, visualCol) => {
                const isLight = (rIdx + fIdx) % 2 === 0;
                const square = `${FILES[fIdx]}${8 - rIdx}`;
                const isHighlighted =
                  currentStep.from === square || currentStep.to === square;
                const piece = matrix[rIdx]?.[fIdx] ?? null;

                return (
                  <div
                    key={square}
                    className="relative flex items-center justify-center"
                    style={{
                      backgroundColor: isLight ? "#f4efe2" : "#b39972",
                      boxShadow: isHighlighted
                        ? "inset 0 0 0 999px rgba(154, 111, 29, 0.34)"
                        : undefined,
                    }}
                  >
                    {visualCol === 0 ? (
                      <span
                        className="pointer-events-none absolute top-0.5 left-0.5 text-[8px] font-bold leading-none"
                        style={{ color: isLight ? "#8d7552" : "#f4efe2" }}
                      >
                        {8 - rIdx}
                      </span>
                    ) : null}
                    {visualRow === 7 ? (
                      <span
                        className="pointer-events-none absolute right-0.5 bottom-0.5 text-[8px] font-bold leading-none"
                        style={{ color: isLight ? "#8d7552" : "#f4efe2" }}
                      >
                        {FILES[fIdx]}
                      </span>
                    ) : null}
                    {piece ? <PieceSvg code={piece} /> : null}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="flex w-full items-center justify-between px-0.5 text-xs font-semibold text-ink">
          <span className="truncate">{bottomName}</span>
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            title="Retourner l'échiquier · touche F"
            className="text-xs font-medium text-gold hover:underline"
          >
            ↺ Retourner
          </button>
        </div>

        {/* Boutons centrés sous l'échiquier */}
        <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
          <button
            type="button"
            disabled={safeIndex === 0}
            onClick={() => setStepIndex(0)}
            aria-label="Position initiale"
            title="Début de partie · flèche Haut"
            className="tdr-btn-secondary tdr-btn-sm px-2.5"
          >
            ⏮
          </button>
          <button
            type="button"
            disabled={safeIndex === 0}
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            aria-label="Coup précédent"
            title="Coup précédent · flèche Gauche"
            className="tdr-btn-secondary tdr-btn-sm px-3"
          >
            ◀
          </button>
          <button
            type="button"
            disabled={safeIndex >= totalMoves}
            onClick={() => setStepIndex((i) => Math.min(totalMoves, i + 1))}
            aria-label="Coup suivant"
            title="Coup suivant · flèche Droite"
            className="tdr-btn-secondary tdr-btn-sm px-3"
          >
            ▶
          </button>
          <button
            type="button"
            disabled={safeIndex >= totalMoves}
            onClick={() => setStepIndex(totalMoves)}
            aria-label="Fin de partie"
            title="Fin de partie · flèche Bas"
            className="tdr-btn-secondary tdr-btn-sm px-2.5"
          >
            ⏭
          </button>
        </div>

        <p className="text-center text-xs font-medium text-ink-muted tabular-nums">
          {safeIndex === 0
            ? "Position de départ"
            : `${currentStep.moveNumber}${currentStep.color === "b" ? "..." : "."} ${currentStep.san ?? ""}`}{" "}
          · {safeIndex} / {totalMoves}
        </p>

        <p className="text-center text-[11px] text-ink-muted">
          Clavier · ← → coups · ↑ ↓ début et fin · F retourner
        </p>
      </div>

      {/* Liste des coups centrée et aérée */}
      <div className="mx-auto max-w-xl max-h-40 overflow-y-auto tdr-scroll rounded-[12px] border border-line bg-surface/80 p-3 text-xs leading-relaxed">
        {movePairs.length === 0 ? (
          <p className="text-center text-ink-muted">Aucun coup enregistré.</p>
        ) : (
          <div className="flex flex-wrap justify-center gap-x-2 gap-y-1 tabular-nums">
            {movePairs.map((pair) => (
              <span key={pair.moveNumber} className="inline-flex items-center gap-1">
                <span className="text-ink-muted font-medium">
                  {pair.moveNumber}.
                </span>
                {pair.white ? (
                  <button
                    type="button"
                    onClick={() => setStepIndex(pair.white!.idx)}
                    className={`rounded px-1.5 py-0.5 font-medium transition-colors ${
                      safeIndex === pair.white.idx
                        ? "bg-gold text-white"
                        : "text-ink hover:bg-card"
                    }`}
                  >
                    {pair.white.san}
                  </button>
                ) : null}
                {pair.black ? (
                  <button
                    type="button"
                    onClick={() => setStepIndex(pair.black!.idx)}
                    className={`rounded px-1.5 py-0.5 font-medium transition-colors ${
                      safeIndex === pair.black.idx
                        ? "bg-gold text-white"
                        : "text-ink hover:bg-card"
                    }`}
                  >
                    {pair.black.san}
                  </button>
                ) : null}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
