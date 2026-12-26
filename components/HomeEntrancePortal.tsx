"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import {
  InteractiveEpacLogo,
  type LogoReactionState,
} from "@/components/InteractiveEpacLogo";

interface PortalCardItem {
  href: string;
  title: string;
  bgImage: string;
}

const PORTAL_CARDS: PortalCardItem[] = [
  {
    href: "/tournois",
    title: "Tournois",
    bgImage: "/cards/card-tournois.png",
  },
  {
    href: "/ligue",
    title: "Ligue des Challengers",
    bgImage: "/cards/card-ligue.png",
  },
  {
    href: "/duels",
    title: "Duels pour le Trône",
    bgImage: "/cards/card-duels.png",
  },
  {
    href: "/parties",
    title: "Retour sur les parties",
    bgImage: "/cards/card-parties.png",
  },
  {
    href: "/blog",
    title: "Blog",
    bgImage: "/cards/card-blog.png",
  },
  {
    href: "/tchat",
    title: "Tchat",
    bgImage: "/cards/card-tchat.png",
  },
];

const TITLE_WORDS = [
  { text: "Club", gold: false },
  { text: "d'échecs", gold: false },
  { text: "de", gold: false },
  { text: "l'EPAC", gold: true },
];

// Décalage synchronisé sans latence (onde rapide du centre vers les bords)
const CARD_SHATTER_WAVE: Array<{
  tx: number;
  ty: number;
  rot: number;
  delay: number;
}> = [
  { tx: -12, ty: 50, rot: -1.6, delay: 22 },
  { tx: 0, ty: 60, rot: 0, delay: 0 },
  { tx: 12, ty: 50, rot: 1.6, delay: 22 },
  { tx: -8, ty: 56, rot: -1, delay: 48 },
  { tx: 0, ty: 64, rot: 0, delay: 28 },
  { tx: 8, ty: 56, rot: 1, delay: 48 },
];

export function HomeEntrancePortal() {
  const [titleTilt, setTitleTilt] = useState({ x: 0, y: 0, active: false });
  const [armorState, setArmorState] = useState<LogoReactionState>({
    shattered: false,
    detachedParts: [],
  });

  const h1Ref = useRef<HTMLHeadingElement | null>(null);
  const charRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const cardSlotRefs = useRef<Array<HTMLDivElement | null>>([]);

  const handleArmorStateChange = useCallback((next: LogoReactionState) => {
    setArmorState((prev) => {
      if (
        prev.shattered === next.shattered &&
        prev.detachedParts.length === next.detachedParts.length &&
        prev.detachedParts.every((p, i) => p === next.detachedParts[i])
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  // Réaction instantanée et synchronisée (zéro latence) des lettres et boutons au clic
  useEffect(() => {
    const resetLetters = () => {
      charRefs.current.forEach((el) => {
        if (!el) return;
        el.style.setProperty("--ltx", "0px");
        el.style.setProperty("--lty", "0px");
        el.style.setProperty("--lrot", "0deg");
        el.style.setProperty("--lsc", "1");
      });
    };

    const resetCards = () => {
      cardSlotRefs.current.forEach((el) => {
        if (!el) return;
        el.style.setProperty("--ctx", "0px");
        el.style.setProperty("--cty", "0px");
        el.style.setProperty("--crot", "0deg");
        el.style.setProperty("--csc", "1");
        el.style.setProperty("--cdelay", "0ms");
      });
    };

    const applyCardWave = (intensity: number) => {
      cardSlotRefs.current.forEach((el, idx) => {
        if (!el) return;
        const w = CARD_SHATTER_WAVE[idx] ?? { tx: 0, ty: 50, rot: 0, delay: 20 };
        el.style.setProperty("--ctx", `${(w.tx * intensity).toFixed(1)}px`);
        el.style.setProperty("--cty", `${(w.ty * intensity).toFixed(1)}px`);
        el.style.setProperty("--crot", `${(w.rot * intensity).toFixed(2)}deg`);
        el.style.setProperty("--csc", intensity > 0.85 ? "0.985" : "0.993");
        el.style.setProperty("--cdelay", `${w.delay}ms`);
      });
    };

    if (armorState.shattered) {
      const total = charRefs.current.length;
      const mid = (total - 1) / 2;
      charRefs.current.forEach((el, idx) => {
        if (!el) return;
        const rel = idx - mid;
        const norm = mid > 0 ? rel / mid : 0;
        const wave = ((idx * 37) % 11) - 5;
        const dx = norm * 42 + wave * 3;
        const dy = 20 + (1 - Math.abs(norm)) * 22 + Math.abs(wave) * 1.4;
        const rot = norm * 18 + wave * 2.1;
        el.style.setProperty("--ltx", `${dx.toFixed(1)}px`);
        el.style.setProperty("--lty", `${dy.toFixed(1)}px`);
        el.style.setProperty("--lrot", `${rot.toFixed(1)}deg`);
        el.style.setProperty("--lsc", "0.95");
      });
      applyCardWave(1);
      return;
    }

    const parts = new Set(armorState.detachedParts);
    const bannerOut = parts.has("banner");
    const laurelLeftOut = parts.has("laurelLeft");
    const laurelRightOut = parts.has("laurelRight");

    if (!bannerOut && !laurelLeftOut && !laurelRightOut) {
      resetLetters();
      resetCards();
      return;
    }

    const h1El = h1Ref.current;
    const h1Width = h1El?.offsetWidth ?? 520;
    const h1Center = h1Width / 2;

    charRefs.current.forEach((el, idx) => {
      if (!el) return;
      const cx = el.offsetLeft + el.offsetWidth / 2;
      let pushX = 0;
      let pushY = 0;

      // Le bandeau EPAC descend au centre : les lettres centrales s'écartent et s'abaissent immédiatement
      if (bannerOut) {
        const halfBannerZone = 148;
        const dist = cx - h1Center;
        if (Math.abs(dist) < halfBannerZone) {
          const k = 1 - Math.abs(dist) / halfBannerZone;
          const dir = dist === 0 ? (idx % 2 === 0 ? -1 : 1) : Math.sign(dist);
          pushY = Math.max(pushY, 18 + k * 24);
          pushX = dir * (10 + k * 20);
        }
      }

      // Lauriers : les lettres sur le bord correspondant se décalent doucement
      if (laurelLeftOut && cx < h1Center - 40 && cx > h1Center - 250) {
        const k = 1 - Math.abs(cx - (h1Center - 150)) / 110;
        if (k > 0) {
          pushY = Math.max(pushY, 10 + k * 14);
          pushX -= 6 + k * 10;
        }
      }

      if (laurelRightOut && cx > h1Center + 40 && cx < h1Center + 250) {
        const k = 1 - Math.abs(cx - (h1Center + 150)) / 110;
        if (k > 0) {
          pushY = Math.max(pushY, 10 + k * 14);
          pushX += 6 + k * 10;
        }
      }

      const rot =
        pushY > 0 ? Math.sign(pushX || 1) * (5 + Math.min(9, pushY * 0.2)) : 0;
      el.style.setProperty("--ltx", `${pushX.toFixed(1)}px`);
      el.style.setProperty("--lty", `${pushY.toFixed(1)}px`);
      el.style.setProperty("--lrot", `${rot.toFixed(1)}deg`);
      el.style.setProperty("--lsc", pushY > 0 ? "0.97" : "1");
    });

    // Décalage immédiat des cartes au même instant que EPAC descend (zéro latence)
    if (bannerOut) {
      applyCardWave(0.76);
    } else {
      resetCards();
    }
  }, [armorState]);

  let runningCharIdx = 0;

  return (
    <div className="relative mx-auto flex min-h-[calc(100svh-8.25rem)] w-full flex-col items-center justify-center py-2 sm:py-3 text-center">
      {/* Halo doré respirant derrière l'emblème */}
      <div className="epac-hero-halo" aria-hidden="true" />

      <div className="relative z-10 mx-auto flex w-full max-w-4xl flex-col items-center space-y-4 sm:space-y-5">
        {/* Grand blason interactif façon armure */}
        <div className="relative z-30">
          <InteractiveEpacLogo onStateChange={handleArmorStateChange} />
        </div>

        {/* Titre toujours au-dessus des cartes (z-20) et réactif au blason */}
        <div
          className="relative z-20 px-2"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const nx = (e.clientX - r.left) / r.width - 0.5;
            const ny = (e.clientY - r.top) / r.height - 0.5;
            setTitleTilt({ x: nx, y: ny, active: true });
          }}
          onPointerLeave={() => setTitleTilt({ x: 0, y: 0, active: false })}
        >
          <h1
            ref={h1Ref}
            className="relative font-display text-4xl font-bold tracking-tight leading-[1.16] sm:text-5xl lg:text-[3.95rem] select-none transition-transform duration-200 ease-out"
            style={{
              transform: titleTilt.active
                ? `perspective(900px) rotateX(${(-titleTilt.y * 5).toFixed(2)}deg) rotateY(${(titleTilt.x * 6).toFixed(2)}deg) translateY(-2px)`
                : "none",
            }}
          >
            {TITLE_WORDS.map((word, wordIdx) => (
              <span
                key={word.text}
                className="inline-block mr-[0.26em] last:mr-0"
              >
                {[...word.text].map((char, charIdx) => {
                  const globalIdx = runningCharIdx++;
                  const animIdx = wordIdx * 6 + charIdx;
                  return (
                    <span
                      key={`${wordIdx}-${charIdx}`}
                      ref={(el) => {
                        charRefs.current[globalIdx] = el;
                      }}
                      className="epac-char-react"
                    >
                      <span
                        style={{ "--i": animIdx } as CSSProperties}
                        className={`epac-char inline-block transition-transform duration-200 hover:-translate-y-1.5 hover:scale-110 ${
                          word.gold ? "epac-text-gold-grad" : "text-ink"
                        }`}
                      >
                        {char}
                      </span>
                    </span>
                  );
                })}
              </span>
            ))}
          </h1>
        </div>

        {/* Cartes uniformes blanc-marron isolées visuellement du fond par un voile opaque doux */}
        <nav
          aria-label="Rubriques de la plateforme"
          className="relative z-10 grid w-full max-w-4xl grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3"
        >
          {PORTAL_CARDS.map((card, idx) => (
            <div
              key={card.href}
              style={{ "--d": idx } as CSSProperties}
              className="epac-portal-enter"
            >
              <div
                ref={(el) => {
                  cardSlotRefs.current[idx] = el;
                }}
                className="epac-portal-slot"
              >
                <Link
                  href={card.href}
                  onPointerMove={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    e.currentTarget.style.setProperty(
                      "--mx",
                      `${((e.clientX - r.left) / r.width) * 100}%`
                    );
                    e.currentTarget.style.setProperty(
                      "--my",
                      `${((e.clientY - r.top) / r.height) * 100}%`
                    );
                  }}
                  className="epac-portal-card group flex min-h-[106px] sm:min-h-[118px] items-center justify-center rounded-[18px] px-5 py-4 text-center"
                >
                  {/* Illustration transparente en arrière-plan discret */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={card.bgImage}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-3 -right-3 h-32 w-32 object-contain opacity-[0.22] transition-all duration-300 group-hover:scale-110 group-hover:opacity-[0.34] mix-blend-multiply select-none sm:h-36 sm:w-36"
                  />

                  <h2 className="relative z-10 font-display text-[1.35rem] font-bold leading-[1.22] tracking-tight text-ink drop-shadow-[0_1px_10px_rgba(255,255,255,0.92)] transition-colors duration-200 group-hover:text-gold-hover sm:text-[1.48rem]">
                    {card.title}
                  </h2>
                </Link>
              </div>
            </div>
          ))}
        </nav>
      </div>
    </div>
  );
}
