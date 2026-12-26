"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { CrownIcon } from "@/components/ChessIcons";

interface ConfettiPiece {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  color: string;
  opacity: number;
}

const CONFETTI_COLORS = [
  "#b88b32", // or antique
  "#d6ad62", // or doux
  "#1c2432", // encre marine
  "#1e7a52", // émeraude sobre
  "#8c95a6", // ardoise claire
];

export function ChampionCelebration({
  tournamentId,
  tournamentName,
  winnerName,
  winnerLichessUsername,
  finalistName = null,
  finalScoreLabel = null,
  playerCount,
}: {
  tournamentId: string;
  tournamentName: string;
  winnerName: string;
  winnerLichessUsername: string;
  finalistName?: string | null;
  finalScoreLabel?: string | null;
  playerCount?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (reducedMotion) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const pieceCount = Math.min(72, Math.max(36, Math.floor(width / 20)));
    const pieces: ConfettiPiece[] = Array.from({ length: pieceCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * -height,
      w: 5 + Math.random() * 5,
      h: 3 + Math.random() * 4,
      vx: (Math.random() - 0.5) * 1.1,
      vy: 1.4 + Math.random() * 1.8,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.1,
      color:
        CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)]!,
      opacity: 0.4 + Math.random() * 0.4,
    }));

    const tick = () => {
      ctx.clearRect(0, 0, width, height);

      for (const p of pieces) {
        p.x += p.vx + Math.sin(p.angle) * 0.3;
        p.y += p.vy;
        p.angle += p.spin;

        if (p.y > height + 20) {
          p.y = -20 - Math.random() * 40;
          p.x = Math.random() * width;
        }
        if (p.x > width + 20) p.x = -20;
        if (p.x < -20) p.x = width + 20;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.globalAlpha = p.opacity;
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }

      animationId = window.requestAnimationFrame(tick);
    };

    animationId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(animationId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <div className="relative min-h-[68vh] flex flex-col items-center justify-center py-10 px-2 sm:px-4">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full z-0"
      />

      <section className="relative z-10 w-full max-w-2xl overflow-hidden rounded-[20px] border border-gold-border bg-card/95 backdrop-blur-md chess-grid-subtle px-6 py-12 text-center shadow-[0_18px_48px_rgba(154,111,29,0.14)] sm:px-14 sm:py-16 space-y-7 animate-reveal">
        <div className="inline-flex items-center gap-2 rounded-full border border-gold-border bg-gold-soft px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">
          <span>Tournoi terminé</span>
        </div>

        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-gold-border bg-gold-soft text-gold">
          <CrownIcon className="h-8 w-8" />
        </div>

        <p className="text-xs font-semibold uppercase tracking-[0.26em] text-gold sm:text-sm">
          Le Roi du Mois
        </p>

        <div className="mx-auto h-px w-20 bg-gold-border" />

        <div className="space-y-3">
          <h1 className="font-display text-4xl font-semibold tracking-tight text-ink sm:text-6xl">
            {winnerName}
          </h1>

          <p className="text-sm text-ink-secondary sm:text-base">
            Identifiant Lichess :{" "}
            <a
              href={`https://lichess.org/@/${encodeURIComponent(winnerLichessUsername)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-gold hover:underline"
            >
              @{winnerLichessUsername}
            </a>
          </p>
        </div>

        {finalScoreLabel || finalistName ? (
          <div className="mx-auto max-w-md rounded-xl border border-line bg-surface/85 px-5 py-3.5 text-sm space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-muted">
              Résultat de la finale
            </p>
            {finalScoreLabel ? (
              <p className="font-display text-2xl font-semibold text-gold tabular-nums">
                {finalScoreLabel}
              </p>
            ) : null}
            {finalistName ? (
              <p className="text-xs text-ink-secondary">
                Face à <strong className="text-ink">{finalistName}</strong>
              </p>
            ) : null}
          </div>
        ) : null}

        <p className="text-sm text-ink-muted">
          {tournamentName}
          {playerCount ? ` · ${playerCount} participants` : ""}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href={`/t/${tournamentId}?details=1`}
            className="tdr-btn-primary px-5 py-2.5 text-sm"
          >
            Voir les résultats et l&apos;arbre
          </Link>
          <Link
            href={`/t/${tournamentId}/matchs`}
            className="tdr-btn-secondary px-5 py-2.5 text-sm"
          >
            Voir les matchs
          </Link>
          <Link
            href="/roi-du-mois"
            className="tdr-btn-secondary px-5 py-2.5 text-sm"
          >
            Palmarès complet
          </Link>
        </div>
      </section>
    </div>
  );
}
