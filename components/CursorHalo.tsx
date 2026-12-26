"use client";

import { useEffect, useRef } from "react";

/**
 * Halo doré discret suivant le curseur sur ordinateur (sans impact sur le tactile).
 */
export function CursorHalo() {
  const haloRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const finePointer = window.matchMedia(
      "(hover: hover) and (pointer: fine)"
    ).matches;

    if (prefersReduced || !finePointer) return;

    const el = haloRef.current;
    if (!el) return;

    let raf = 0;
    let targetX = -999;
    let targetY = -999;
    let visible = false;

    const update = () => {
      raf = 0;
      el.style.transform = `translate3d(${targetX}px, ${targetY}px, 0)`;
      if (!visible) {
        visible = true;
        el.style.opacity = "1";
      }
    };

    const onMove = (e: PointerEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      if (!raf) {
        raf = window.requestAnimationFrame(update);
      }
    };

    const onLeave = () => {
      visible = false;
      el.style.opacity = "0";
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("mouseleave", onLeave);

    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("mouseleave", onLeave);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div
      ref={haloRef}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 -z-10 h-[440px] w-[440px] -ml-[220px] -mt-[220px] rounded-full opacity-0 transition-opacity duration-300"
      style={{
        background:
          "radial-gradient(circle, rgba(184, 139, 50, 0.13) 0%, rgba(154, 111, 29, 0.04) 42%, transparent 70%)",
      }}
    />
  );
}
