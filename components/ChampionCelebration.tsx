"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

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
  "#1d2d44", // accent marine
  "#c59b27", // or sobre
  "#dfc066", // or clair
  "#6e7785", // ardoise
  "#3b4d66", // bleu nuit clair
];

export function ChampionCelebration({
  tournamentId,
  tournamentName,
  winnerName,
  winnerLichessUsername,
}: {
  tournamentId: string;
  tournamentName: string;
  winnerName: string;
  winnerLichessUsername: string;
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

    const pieceCount = Math.min(90, Math.max(45, Math.floor(width / 16)));
    const pieces: ConfettiPiece[] = Array.from({ length: pieceCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * -height,
      w: 6 + Math.random() * 6,
      h: 4 + Math.random() * 4,
      vx: (Math.random() - 0.5) * 1.4,
      vy: 1.6 + Math.random() * 2.1,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.12,
      color:
        CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)]!,
      opacity: 0.55 + Math.random() * 0.35,
    }));

    const tick = () => {
      ctx.clearRect(0, 0, width, height);

      for (const p of pieces) {
        p.x += p.vx + Math.sin(p.angle) * 0.35;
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
    <div className="relative min-h-[65vh] flex flex-col items-center justify-center py-12 px-4">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full z-0"
      />

      <section className="relative z-10 w-full max-w-2xl rounded-xl border border-line bg-surface/95 backdrop-blur-sm px-6 py-12 text-center shadow-sm sm:px-12 sm:py-16 space-y-6">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#9b7a1a] sm:text-sm">
          Le Roi du Mois
        </p>

        <div className="mx-auto h-px w-16 bg-line-strong" />

        <div className="space-y-3">
          <h1 className="text-4xl font-semibold tracking-tight text-ink sm:text-6xl">
            {winnerName}
          </h1>

          <p className="text-sm text-ink-secondary sm:text-base">
            Identifiant Lichess :{" "}
            <a
              href={`https://lichess.org/@/${encodeURIComponent(winnerLichessUsername)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-accent hover:underline"
            >
              {winnerLichessUsername}
            </a>
          </p>
        </div>

        <p className="text-sm text-ink-muted">{tournamentName}</p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-4">
          <Link
            href={`/t/${tournamentId}?details=1`}
            className="inline-flex items-center rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover transition-colors"
          >
            Voir le tournoi
          </Link>
          <Link
            href="/"
            className="inline-flex items-center rounded-md border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink-secondary hover:bg-muted hover:text-ink transition-colors"
          >
            Tous les tournois
          </Link>
        </div>
      </section>
    </div>
  );
}
