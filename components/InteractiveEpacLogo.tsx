"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import {
  EPAC_SETTINGS_EVENT,
  isLogoHoldModeEnabled,
} from "@/lib/ui-settings";

export type LogoPartId =
  | "crown"
  | "ring"
  | "shield"
  | "knight"
  | "rook"
  | "laurelLeft"
  | "laurelRight"
  | "banner";

type CrackStage = "none" | "impacting" | "lodged" | "extracting" | "healing";

interface PartGeometry {
  label: string;
  entry: { tx: string; ty: string; rot: string; sc: string };
  hoverSpread: { tx: string; ty: string; rot: string; sc: string };
  detach: { tx: string; ty: string; rot: string; sc: string };
  shatter: { tx: string; ty: string; rot: string; sc: string };
  dockDelayMs: number;
}

const PART_CONFIG: Record<LogoPartId, PartGeometry> = {
  shield: {
    label: "Écu damier",
    entry: { tx: "0px", ty: "-16px", rot: "0deg", sc: "0.86" },
    hoverSpread: { tx: "0px", ty: "-4px", rot: "0deg", sc: "1.02" },
    detach: { tx: "0px", ty: "-28px", rot: "0deg", sc: "0.91" },
    shatter: { tx: "-14px", ty: "-58px", rot: "-9deg", sc: "0.86" },
    dockDelayMs: 0,
  },
  ring: {
    label: "Anneau horloge",
    entry: { tx: "0px", ty: "-8px", rot: "14deg", sc: "1.12" },
    hoverSpread: { tx: "0px", ty: "0px", rot: "3deg", sc: "1.025" },
    detach: { tx: "0px", ty: "-18px", rot: "20deg", sc: "1.14" },
    shatter: { tx: "20px", ty: "-46px", rot: "34deg", sc: "1.22" },
    dockDelayMs: 110,
  },
  laurelLeft: {
    label: "Laurier gauche",
    entry: { tx: "-56px", ty: "12px", rot: "-14deg", sc: "1.04" },
    hoverSpread: { tx: "-6px", ty: "2px", rot: "-2.5deg", sc: "1.015" },
    detach: { tx: "-74px", ty: "32px", rot: "-20deg", sc: "1.05" },
    shatter: { tx: "-152px", ty: "68px", rot: "-38deg", sc: "1.1" },
    dockDelayMs: 200,
  },
  laurelRight: {
    label: "Laurier droit",
    entry: { tx: "56px", ty: "12px", rot: "14deg", sc: "1.04" },
    hoverSpread: { tx: "6px", ty: "2px", rot: "2.5deg", sc: "1.015" },
    detach: { tx: "74px", ty: "32px", rot: "20deg", sc: "1.05" },
    shatter: { tx: "152px", ty: "68px", rot: "38deg", sc: "1.1" },
    dockDelayMs: 200,
  },
  rook: {
    label: "Tour",
    entry: { tx: "54px", ty: "-28px", rot: "10deg", sc: "1.06" },
    hoverSpread: { tx: "5px", ty: "-3px", rot: "1.8deg", sc: "1.02" },
    detach: { tx: "78px", ty: "-28px", rot: "14deg", sc: "1.07" },
    shatter: { tx: "138px", ty: "-88px", rot: "28deg", sc: "1.12" },
    dockDelayMs: 320,
  },
  knight: {
    label: "Cavalier",
    entry: { tx: "-54px", ty: "-24px", rot: "-10deg", sc: "1.06" },
    hoverSpread: { tx: "-5px", ty: "-3px", rot: "-1.8deg", sc: "1.02" },
    detach: { tx: "-78px", ty: "-24px", rot: "-15deg", sc: "1.07" },
    shatter: { tx: "-144px", ty: "-80px", rot: "-26deg", sc: "1.12" },
    dockDelayMs: 420,
  },
  banner: {
    label: "Bandeau EPAC",
    entry: { tx: "0px", ty: "26px", rot: "0deg", sc: "1.05" },
    hoverSpread: { tx: "0px", ty: "6px", rot: "0deg", sc: "1.015" },
    detach: { tx: "0px", ty: "76px", rot: "0deg", sc: "1.07" },
    shatter: { tx: "-8px", ty: "130px", rot: "7deg", sc: "1.1" },
    dockDelayMs: 520,
  },
  crown: {
    label: "Couronne royale",
    entry: { tx: "0px", ty: "-54px", rot: "-8deg", sc: "1.08" },
    hoverSpread: { tx: "0px", ty: "-7px", rot: "0deg", sc: "1.025" },
    detach: { tx: "0px", ty: "-76px", rot: "-10deg", sc: "1.09" },
    shatter: { tx: "14px", ty: "-136px", rot: "-24deg", sc: "1.16" },
    dockDelayMs: 630,
  },
};

const ALL_PARTS = Object.keys(PART_CONFIG) as LogoPartId[];
const INACTIVITY_REASSEMBLE_MS = 1850;
const SHATTER_REASSEMBLE_MS = 2300;

// Éclats projetés vers l'extérieur au moment du bris
const FLYING_SPLINTERS: Array<{
  tx: string;
  ty: string;
  rot: string;
  size: number;
  gold: boolean;
}> = [
  { tx: "-180px", ty: "-135px", rot: "-140deg", size: 12, gold: false },
  { tx: "195px", ty: "-118px", rot: "165deg", size: 14, gold: true },
  { tx: "225px", ty: "42px", rot: "110deg", size: 11, gold: false },
  { tx: "-210px", ty: "64px", rot: "-125deg", size: 13, gold: true },
  { tx: "-96px", ty: "-195px", rot: "-95deg", size: 10, gold: false },
  { tx: "120px", ty: "185px", rot: "145deg", size: 15, gold: false },
  { tx: "-135px", ty: "172px", rot: "-170deg", size: 11, gold: true },
  { tx: "74px", ty: "-182px", rot: "85deg", size: 10, gold: false },
];

const subscribeHoldMode = (onStoreChange: () => void) => {
  window.addEventListener(EPAC_SETTINGS_EVENT, onStoreChange);
  return () => window.removeEventListener(EPAC_SETTINGS_EVENT, onStoreChange);
};

function roundCoord(value: number): number {
  return Number(value.toFixed(2));
}

export interface LogoReactionState {
  shattered: boolean;
  detachedParts: LogoPartId[];
}

export function InteractiveEpacLogo({
  onStateChange,
}: {
  onStateChange?: (state: LogoReactionState) => void;
} = {}) {
  const [mounted, setMounted] = useState(false);
  const [detached, setDetached] = useState<Partial<Record<LogoPartId, boolean>>>(
    {}
  );
  const [shattered, setShattered] = useState(false);
  const [crackStage, setCrackStage] = useState<CrackStage>("none");
  const [impactOrigin, setImpactOrigin] = useState<{ x: number; y: number } | null>(
    null
  );
  const [logoHovered, setLogoHovered] = useState(false);
  const [hoveredPart, setHoveredPart] = useState<LogoPartId | null>(null);
  const [dockingFlash, setDockingFlash] = useState(false);
  const [screenShake, setScreenShake] = useState(false);

  const holdMode = useSyncExternalStore(
    subscribeHoldMode,
    isLogoHoldModeEnabled,
    () => false
  );

  const inactivityTimerRef = useRef<number | null>(null);
  const crackTimersRef = useRef<number[]>([]);
  const dockingTimerRef = useRef<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Coordonnées strictement arrondies à 2 décimales pour garantir 0 écart SSR/Client
  const ringTicks = useMemo(() => {
    const ticks: Array<{
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      major: boolean;
    }> = [];
    const cx = 256;
    const cy = 274;
    for (let i = 0; i < 36; i += 1) {
      const deg = i * 10;
      const rad = (deg * Math.PI) / 180;
      const major = i % 3 === 0;
      const rIn = major ? 158 : 163;
      const rOut = 174;
      ticks.push({
        x1: roundCoord(cx + Math.cos(rad) * rIn),
        y1: roundCoord(cy + Math.sin(rad) * rIn),
        x2: roundCoord(cx + Math.cos(rad) * rOut),
        y2: roundCoord(cy + Math.sin(rad) * rOut),
        major,
      });
    }
    return ticks;
  }, []);

  const clearInactivityTimer = useCallback(() => {
    if (inactivityTimerRef.current !== null) {
      window.clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }
  }, []);

  const clearCrackTimers = useCallback(() => {
    crackTimersRef.current.forEach((id) => window.clearTimeout(id));
    crackTimersRef.current = [];
  }, []);

  const triggerDockingFlash = useCallback((delayMs = 1350) => {
    if (dockingTimerRef.current !== null) {
      window.clearTimeout(dockingTimerRef.current);
    }
    dockingTimerRef.current = window.setTimeout(() => {
      setDockingFlash(true);
      dockingTimerRef.current = window.setTimeout(() => {
        setDockingFlash(false);
        dockingTimerRef.current = null;
      }, 620);
    }, delayMs);
  }, []);

  const reassembleAllPieces = useCallback(() => {
    clearInactivityTimer();
    setDetached({});
    setShattered(false);
    triggerDockingFlash(1250);
  }, [clearInactivityTimer, triggerDockingFlash]);

  const extractLodgedBranch = useCallback(
    (reassembleRestAfter: boolean) => {
      clearInactivityTimer();
      clearCrackTimers();

      setCrackStage((prev) => {
        if (prev !== "impacting" && prev !== "lodged") return prev;
        return "extracting";
      });

      // 1. La tige tente de forcer le collet de verre puis se dégage (~1150 ms)
      const t1 = window.setTimeout(() => {
        setCrackStage("healing");
      }, 1150);

      // 2. Le trou et les éclats restent brièvement exposés seuls avant cicatrisation (~1900 ms)
      const t2 = window.setTimeout(() => {
        setCrackStage("none");
        setImpactOrigin(null);
        if (reassembleRestAfter) {
          setDetached({});
          setShattered(false);
          triggerDockingFlash(1250);
        } else {
          setDetached((prev) => ({ ...prev, laurelRight: false }));
          triggerDockingFlash(520);
        }
      }, 1900);

      crackTimersRef.current.push(t1, t2);
    },
    [clearCrackTimers, clearInactivityTimer, triggerDockingFlash]
  );

  const scheduleAutoInactivity = useCallback(
    (delayMs: number, hasBranchLodged: boolean) => {
      clearInactivityTimer();
      if (isLogoHoldModeEnabled()) return;
      inactivityTimerRef.current = window.setTimeout(() => {
        inactivityTimerRef.current = null;
        if (isLogoHoldModeEnabled()) return;
        if (hasBranchLodged) {
          extractLodgedBranch(true);
        } else {
          reassembleAllPieces();
        }
      }, delayMs);
    },
    [clearInactivityTimer, extractLodgedBranch, reassembleAllPieces]
  );

  // Assemblage initial façon Megazord à l'arrivée sur la page (sans gêner le titre)
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const mountTimer = window.setTimeout(() => {
        setMounted(true);
        triggerDockingFlash(1050);
      }, 60);
      crackTimersRef.current.push(mountTimer);
    });

    return () => {
      window.cancelAnimationFrame(frame);
      clearInactivityTimer();
      clearCrackTimers();
      if (dockingTimerRef.current !== null) {
        window.clearTimeout(dockingTimerRef.current);
      }
    };
  }, [clearCrackTimers, clearInactivityTimer, triggerDockingFlash]);

  const detachedParts = useMemo(
    () => ALL_PARTS.filter((p) => Boolean(detached[p])),
    [detached]
  );
  const anyDetached = detachedParts.length > 0;

  useEffect(() => {
    onStateChange?.({
      shattered,
      detachedParts,
    });
  }, [detachedParts, onStateChange, shattered]);

  // Clic dans une zone vide de la page -> réassemblage intuitif
  useEffect(() => {
    if (!anyDetached && crackStage === "none") return;

    const onDocumentClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (
        target.closest(
          "a[href], button, input, textarea, select, [role='dialog'], header, .epac-portal-card, .epac-armor-part, .epac-fracture-zone"
        )
      ) {
        return;
      }

      if (crackStage === "impacting" || crackStage === "lodged") {
        extractLodgedBranch(true);
      } else if (crackStage === "none" && anyDetached) {
        reassembleAllPieces();
      }
    };

    document.addEventListener("click", onDocumentClick);
    return () => document.removeEventListener("click", onDocumentClick);
  }, [anyDetached, crackStage, extractLodgedBranch, reassembleAllPieces]);

  const togglePart = useCallback(
    (part: LogoPartId) => {
      if (
        part === "laurelRight" &&
        (crackStage === "impacting" || crackStage === "lodged")
      ) {
        extractLodgedBranch(false);
        return;
      }

      const nextValue = !detached[part];
      const nextMap = { ...detached, [part]: nextValue };
      setDetached(nextMap);

      const stillDetached = ALL_PARTS.some((p) => Boolean(nextMap[p]));
      const branchOut = crackStage === "impacting" || crackStage === "lodged";

      if (!holdMode) {
        if (stillDetached || branchOut) {
          scheduleAutoInactivity(INACTIVITY_REASSEMBLE_MS, branchOut);
        } else {
          clearInactivityTimer();
        }
      }
    },
    [
      clearInactivityTimer,
      crackStage,
      detached,
      extractLodgedBranch,
      holdMode,
      scheduleAutoInactivity,
    ]
  );

  const triggerShatter = useCallback(() => {
    clearInactivityTimer();
    clearCrackTimers();

    const rect = svgRef.current?.getBoundingClientRect();
    if (rect) {
      setImpactOrigin({
        x: Math.round(rect.left + rect.width * 0.5),
        y: Math.round(rect.top + rect.height * 0.52),
      });
    } else {
      setImpactOrigin(null);
    }

    const allOut: Partial<Record<LogoPartId, boolean>> = {};
    ALL_PARTS.forEach((p) => {
      allOut[p] = true;
    });
    setShattered(true);
    setDetached(allOut);
    setScreenShake(true);
    setCrackStage("impacting");

    const tShake = window.setTimeout(() => setScreenShake(false), 430);
    const tLodged = window.setTimeout(() => setCrackStage("lodged"), 380);
    crackTimersRef.current.push(tShake, tLodged);

    if (!holdMode) {
      scheduleAutoInactivity(SHATTER_REASSEMBLE_MS, true);
    }
  }, [clearCrackTimers, clearInactivityTimer, holdMode, scheduleAutoInactivity]);

  function handleCrackClick(event: React.MouseEvent) {
    event.stopPropagation();
    if (crackStage === "impacting" || crackStage === "lodged") {
      extractLodgedBranch(!holdMode);
    }
  }

  function getPartStateProps(part: LogoPartId): {
    className: string;
    style: CSSProperties;
  } {
    const cfg = PART_CONFIG[part];
    const isBranchLaunched = part === "laurelRight" && crackStage !== "none";
    const isInitialOut = !mounted;
    const isDetachedOut = Boolean(detached[part]);
    const isOut = isInitialOut || isDetachedOut;
    const isSpread = mounted && !isOut && (logoHovered || hoveredPart === part);
    const isDirectHover = mounted && !isOut && hoveredPart === part;

    let tx = "0px";
    let ty = "0px";
    let rot = "0deg";
    let sc = "1";
    let delay = "0ms";

    if (isInitialOut) {
      tx = cfg.entry.tx;
      ty = cfg.entry.ty;
      rot = cfg.entry.rot;
      sc = cfg.entry.sc;
    } else if (isDetachedOut) {
      const vec = shattered ? cfg.shatter : cfg.detach;
      tx = vec.tx;
      ty = vec.ty;
      rot = vec.rot;
      sc = vec.sc;
      delay = "0ms";
    } else if (isDirectHover) {
      const hx = parseFloat(cfg.hoverSpread.tx) * 2.1;
      const hy = parseFloat(cfg.hoverSpread.ty) * 2.1;
      const hrot = parseFloat(cfg.hoverSpread.rot) * 1.9;
      tx = `${hx}px`;
      ty = `${hy}px`;
      rot = `${hrot}deg`;
      sc = "1.045";
      delay = "0ms";
    } else if (isSpread) {
      tx = cfg.hoverSpread.tx;
      ty = cfg.hoverSpread.ty;
      rot = cfg.hoverSpread.rot;
      sc = cfg.hoverSpread.sc;
      delay = "0ms";
    } else {
      delay = `${cfg.dockDelayMs}ms`;
    }

    const classes = ["epac-armor-part"];
    if (isBranchLaunched) {
      classes.push("is-launched");
    } else if (isOut) {
      classes.push(shattered ? "is-shattered" : "is-detached");
    } else if (isDirectHover) {
      classes.push("is-hover-focus");
    } else if (isSpread) {
      classes.push("is-hover-spread");
    } else {
      classes.push("is-locked");
    }

    return {
      className: classes.join(" "),
      style: {
        "--tx": tx,
        "--ty": ty,
        "--rot": rot,
        "--sc": sc,
        "--delay": delay,
      } as CSSProperties,
    };
  }

  function makePartHandlers(part: LogoPartId, isCenterZone = false) {
    const { className, style } = getPartStateProps(part);
    return {
      "data-part": part,
      role: "button" as const,
      tabIndex: 0,
      "aria-label": PART_CONFIG[part].label,
      className,
      style,
      onPointerEnter: () => setHoveredPart(part),
      onPointerLeave: () =>
        setHoveredPart((prev) => (prev === part ? null : prev)),
      onClick: (event: React.MouseEvent) => {
        event.stopPropagation();
        togglePart(part);
      },
      onDoubleClick: isCenterZone
        ? (event: React.MouseEvent) => {
            event.stopPropagation();
            triggerShatter();
          }
        : undefined,
      onKeyDown: (event: React.KeyboardEvent) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          togglePart(part);
        }
      },
    };
  }

  return (
    <>
      <div
        className={`relative flex flex-col items-center ${
          screenShake ? "epac-impact-shake" : ""
        }`}
      >
        <svg
          ref={svgRef}
          viewBox="0 8 512 492"
          role="img"
          aria-label="Blason interactif du Club d'échecs de l'EPAC"
          onPointerEnter={() => setLogoHovered(true)}
          onPointerLeave={() => {
            setLogoHovered(false);
            setHoveredPart(null);
          }}
          className="h-44 w-44 sm:h-[clamp(190px,28vh,295px)] sm:w-[clamp(190px,28vh,295px)] overflow-visible select-none drop-shadow-[0_18px_32px_rgba(28,36,50,0.16)]"
        >
          <defs>
            <linearGradient id="epacGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#c79b3c" />
              <stop offset="52%" stopColor="#9a6f1d" />
              <stop offset="100%" stopColor="#775311" />
            </linearGradient>
            <clipPath id="epacShieldClip">
              <path d="M256 106 L372 146 V266 C372 342 314 392 256 418 C198 392 140 342 140 266 V146 Z" />
            </clipPath>
          </defs>

          {dockingFlash ? (
            <circle
              cx="256"
              cy="274"
              r="205"
              fill="none"
              stroke="url(#epacGoldGrad)"
              strokeWidth="4"
              className="epac-dock-wave pointer-events-none"
            />
          ) : null}

          {/* 1. Anneau extérieur cranté */}
          <g {...makePartHandlers("ring")}>
            <circle
              cx="256"
              cy="274"
              r="190"
              fill="#faf8f2"
              stroke="#1c2432"
              strokeWidth="12"
            />
            <circle
              cx="256"
              cy="274"
              r="177"
              fill="none"
              stroke="url(#epacGoldGrad)"
              strokeWidth="4.5"
            />
            <circle
              cx="256"
              cy="274"
              r="153"
              fill="none"
              stroke="#1c2432"
              strokeWidth="4"
            />
            <circle
              cx="256"
              cy="274"
              r="146"
              fill="none"
              stroke="url(#epacGoldGrad)"
              strokeWidth="3.5"
            />
            {ringTicks.map((t, i) => (
              <line
                key={i}
                x1={t.x1}
                y1={t.y1}
                x2={t.x2}
                y2={t.y2}
                stroke="#1c2432"
                strokeWidth={t.major ? "3.2" : "1.8"}
                strokeLinecap="round"
              />
            ))}
          </g>

          {/* 2. Laurier gauche */}
          <g {...makePartHandlers("laurelLeft")}>
            <path
              d="M116 446 C62 400 38 326 42 246"
              fill="none"
              stroke="url(#epacGoldGrad)"
              strokeWidth="5"
              strokeLinecap="round"
            />
            {[
              [42, 250, -32],
              [42, 276, -24],
              [46, 304, -14],
              [54, 332, -4],
              [66, 358, 8],
              [82, 384, 20],
              [102, 408, 32],
              [122, 430, 44],
            ].map(([x, y, ang], idx) => (
              <g key={idx} transform={`translate(${x} ${y}) rotate(${ang})`}>
                <path
                  d="M0 0 C-14 -8 -18 -24 -4 -30 C6 -22 8 -8 0 0 Z"
                  fill="url(#epacGoldGrad)"
                />
                <path
                  d="M4 2 C16 -4 24 -16 14 -26 C2 -20 -2 -6 4 2 Z"
                  fill="#b88c34"
                />
              </g>
            ))}
          </g>

          {/* 3. Laurier droit */}
          <g {...makePartHandlers("laurelRight")}>
            <path
              d="M396 446 C450 400 474 326 470 246"
              fill="none"
              stroke="url(#epacGoldGrad)"
              strokeWidth="5"
              strokeLinecap="round"
            />
            {[
              [470, 250, 32],
              [470, 276, 24],
              [466, 304, 14],
              [458, 332, 4],
              [446, 358, -8],
              [430, 384, -20],
              [410, 408, -32],
              [390, 430, -44],
            ].map(([x, y, ang], idx) => (
              <g key={idx} transform={`translate(${x} ${y}) rotate(${ang})`}>
                <path
                  d="M0 0 C14 -8 18 -24 4 -30 C-6 -22 -8 -8 0 0 Z"
                  fill="url(#epacGoldGrad)"
                />
                <path
                  d="M-4 2 C-16 -4 -24 -16 -14 -26 C-2 -20 2 -6 -4 2 Z"
                  fill="#b88c34"
                />
              </g>
            ))}
          </g>

          {/* 4. Écu damier central (zone double-clic) */}
          <g {...makePartHandlers("shield", true)}>
            <path
              d="M256 96 L382 140 V268 C382 350 320 404 256 430 C192 404 130 350 130 268 V140 Z"
              fill="#1c2432"
              stroke="url(#epacGoldGrad)"
              strokeWidth="6"
              strokeLinejoin="round"
            />
            <g clipPath="url(#epacShieldClip)">
              <rect x="136" y="102" width="120" height="162" fill="#1c2432" />
              <rect x="256" y="102" width="120" height="162" fill="#faf8f2" />
              <rect x="136" y="264" width="120" height="162" fill="#faf8f2" />
              <rect x="256" y="264" width="120" height="162" fill="#1c2432" />
            </g>
            <path
              d="M256 106 L372 146 V266 C372 342 314 392 256 418 C198 392 140 342 140 266 V146 Z"
              fill="none"
              stroke="url(#epacGoldGrad)"
              strokeWidth="4"
              strokeLinejoin="round"
            />
          </g>

          {/* 5. Tour en arrière-plan droit (zone double-clic) */}
          <g {...makePartHandlers("rook", true)}>
            <g stroke="#faf8f2" strokeWidth="6" strokeLinejoin="round">
              <path d="M262 172 H278 V186 H290 V172 H306 V186 H318 V172 H334 V206 L322 222 V328 L336 344 V364 H256 V344 L270 328 V222 L262 206 Z" />
            </g>
            <path
              d="M262 172 H278 V186 H290 V172 H306 V186 H318 V172 H334 V206 L322 222 V328 L336 344 V364 H256 V344 L270 328 V222 L262 206 Z"
              fill="#1c2432"
            />
            <rect x="268" y="214" width="56" height="6" rx="2" fill="url(#epacGoldGrad)" />
            <rect x="262" y="334" width="68" height="7" rx="2" fill="url(#epacGoldGrad)" />
            <rect x="256" y="357" width="80" height="7" rx="2" fill="url(#epacGoldGrad)" />
          </g>

          {/* 6. Cavalier au premier plan gauche (zone double-clic) */}
          <g {...makePartHandlers("knight", true)}>
            <path
              d="M216 174 L228 194 C264 202 288 242 282 326 L296 344 V368 H180 V344 L196 326 C202 292 224 274 234 256 C214 268 190 278 176 266 C168 258 170 242 184 226 L198 208 L206 184 Z"
              fill="#1c2432"
              stroke="#faf8f2"
              strokeWidth="6"
              strokeLinejoin="round"
            />
            <path
              d="M216 174 L228 194 C264 202 288 242 282 326 L296 344 V368 H180 V344 L196 326 C202 292 224 274 234 256 C214 268 190 278 176 266 C168 258 170 242 184 226 L198 208 L206 184 Z"
              fill="#1c2432"
            />
            <path
              d="M234 198 C264 210 282 246 276 318 L266 318 C270 256 254 222 228 210 Z"
              fill="url(#epacGoldGrad)"
            />
            <path d="M214 224 L224 218 L226 226 Z" fill="url(#epacGoldGrad)" />
            <rect x="188" y="334" width="100" height="7" rx="2" fill="url(#epacGoldGrad)" />
            <rect x="180" y="361" width="116" height="7" rx="2" fill="url(#epacGoldGrad)" />
          </g>

          {/* 7. Couronne royale dorée au sommet */}
          <g {...makePartHandlers("crown")}>
            <path
              d="M206 86 L190 36 L228 60 L256 20 L284 60 L322 36 L306 86 Z"
              fill="url(#epacGoldGrad)"
              stroke="#faf8f2"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <circle cx="190" cy="34" r="6" fill="#c79b3c" />
            <circle cx="256" cy="18" r="7" fill="#c79b3c" />
            <circle cx="322" cy="34" r="6" fill="#c79b3c" />
            <rect
              x="204"
              y="84"
              width="104"
              height="12"
              rx="6"
              fill="url(#epacGoldGrad)"
              stroke="#faf8f2"
              strokeWidth="2.5"
            />
            <path
              d="M212 101 Q256 108 300 101"
              fill="none"
              stroke="url(#epacGoldGrad)"
              strokeWidth="6"
              strokeLinecap="round"
            />
          </g>

          {/* 8. Bandeau EPAC en bas */}
          <g {...makePartHandlers("banner")}>
            <rect
              x="114"
              y="416"
              width="284"
              height="78"
              rx="6"
              fill="#1c2432"
              stroke="url(#epacGoldGrad)"
              strokeWidth="6"
            />
            <rect
              x="123"
              y="425"
              width="266"
              height="60"
              rx="3"
              fill="none"
              stroke="url(#epacGoldGrad)"
              strokeWidth="2"
            />
            <text
              x="256"
              y="471"
              textAnchor="middle"
              fill="#faf8f2"
              fontSize="48"
              fontWeight="700"
              letterSpacing="8"
              fontFamily="Inter, system-ui, sans-serif"
            >
              EPAC
            </text>
          </g>
        </svg>
      </div>

      {/* Superposition 3D : l'écran explose de l'intérieur vers l'utilisateur */}
      {crackStage !== "none" ? (
        <div
          className={`epac-fracture-overlay stage-${crackStage}`}
          aria-live="polite"
        >
          {/* Flash bref d'impact au moment de l'effraction */}
          {crackStage === "impacting" ? (
            <div className="epac-impact-flash" aria-hidden="true" />
          ) : null}

          <div
            role="button"
            tabIndex={0}
            aria-label="Brèche d'écran et tige d'or — cliquer pour la dégager"
            onClick={handleCrackClick}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                if (crackStage === "impacting" || crackStage === "lodged") {
                  extractLodgedBranch(!holdMode);
                }
              }
            }}
            style={
              impactOrigin
                ? {
                    position: "fixed",
                    left: `${impactOrigin.x}px`,
                    top: `${impactOrigin.y}px`,
                    transform: "translate(-50%, -50%)",
                  }
                : undefined
            }
            className={`epac-fracture-zone stage-${crackStage}`}
          >
            {/* Réfraction floutée autour du point de rupture */}
            <div className="epac-glass-lens" aria-hidden="true" />
            {crackStage === "impacting" ? (
              <div className="epac-shock-ring" aria-hidden="true" />
            ) : null}

            {/* Éclats projetés vers l'avant */}
            {crackStage === "impacting"
              ? FLYING_SPLINTERS.map((sp, i) => (
                  <span
                    key={i}
                    aria-hidden="true"
                    className={`epac-splinter ${sp.gold ? "is-gold" : ""}`}
                    style={
                      {
                        "--stx": sp.tx,
                        "--sty": sp.ty,
                        "--srot": sp.rot,
                        width: `${sp.size}px`,
                        height: `${sp.size * 1.45}px`,
                      } as CSSProperties
                    }
                  />
                ))
              : null}

            {/* Couche 1 : partie arrière de la tige floutée DERRIÈRE le verre + vitre brisée */}
            <svg
              viewBox="0 0 560 560"
              className="epac-crack-svg"
              aria-hidden="true"
            >
              <defs>
                <radialGradient id="epacAbyssHole" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#070b11" stopOpacity="0.98" />
                  <stop offset="68%" stopColor="#121925" stopOpacity="0.92" />
                  <stop offset="100%" stopColor="#1e293b" stopOpacity="0" />
                </radialGradient>

                <linearGradient id="epacShardLight" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
                  <stop offset="55%" stopColor="#dce6f2" stopOpacity="0.52" />
                  <stop offset="100%" stopColor="#64748b" stopOpacity="0.22" />
                </linearGradient>

                <linearGradient id="epacShardShadow" x1="100%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.72" />
                  <stop offset="100%" stopColor="#1e293b" stopOpacity="0.34" />
                </linearGradient>

                <filter id="epacShardDrop" x="-30%" y="-30%" width="160%" height="160%">
                  <feDropShadow dx="1.5" dy="3.5" stdDeviation="2.2" floodColor="#0d131d" floodOpacity="0.34" />
                </filter>

                <filter id="epacBehindGlassBlur" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="2.8" />
                </filter>
              </defs>

              {/* Arrière de la tige caché et flouté DERRIÈRE l'écran (glisse jusqu'au trou au dégagement) */}
              {crackStage !== "healing" ? (
                <g
                  className={`epac-rear-stem stage-${crackStage}`}
                  opacity="0.26"
                  filter="url(#epacBehindGlassBlur)"
                >
                  <path
                    d="M174 162 C210 202 246 242 280 280"
                    fill="none"
                    stroke="#5f420e"
                    strokeWidth="9.5"
                    strokeLinecap="round"
                  />
                  <ellipse
                    cx="204"
                    cy="196"
                    rx="9"
                    ry="19"
                    transform="rotate(-40 204 196)"
                    fill="#755213"
                  />
                  <ellipse
                    cx="236"
                    cy="232"
                    rx="9"
                    ry="19"
                    transform="rotate(-40 236 232)"
                    fill="#755213"
                  />
                </g>
              ) : null}

              {/* Couronne de verre pilé / dépoli autour du petit orifice */}
              <polygon
                points="252,262 273,250 299,257 312,277 303,303 276,310 253,298 247,278"
                fill="rgba(232,240,248,0.62)"
                stroke="rgba(255,255,255,0.9)"
                strokeWidth="1.2"
              />

              {/* Réseau dense et asymétrique de fissures + ramifications */}
              <g
                fill="none"
                stroke="#141c28"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M280 280 L270 260 L262 234 L249 198 L244 154 L229 108" strokeWidth="1.9" strokeOpacity="0.76" />
                <path d="M280 280 L292 262 L306 238 L314 202 L336 160 L352 112" strokeWidth="1.85" strokeOpacity="0.74" />
                <path d="M280 280 L302 273 L332 264 L368 260 L410 246 L456 234" strokeWidth="1.9" strokeOpacity="0.76" />
                <path d="M280 280 L300 293 L328 306 L360 332 L396 358 L438 394" strokeWidth="1.85" strokeOpacity="0.74" />
                <path d="M280 280 L289 304 L295 338 L308 380 L304 426 L316 468" strokeWidth="1.95" strokeOpacity="0.78" />
                <path d="M280 280 L265 300 L246 328 L228 368 L202 414 L180 458" strokeWidth="1.85" strokeOpacity="0.74" />
                <path d="M280 280 L256 286 L222 293 L178 308 L134 316 L96 330" strokeWidth="1.8" strokeOpacity="0.72" />
                <path d="M280 280 L260 268 L230 250 L190 232 L146 206 L106 182" strokeWidth="1.8" strokeOpacity="0.72" />
                {/* Ramifications secondaires */}
                <path d="M262 234 L232 218 L208 192" strokeWidth="1.15" strokeOpacity="0.52" />
                <path d="M306 238 L342 218 L378 210" strokeWidth="1.15" strokeOpacity="0.52" />
                <path d="M332 264 L362 288 L394 298" strokeWidth="1.1" strokeOpacity="0.48" />
                <path d="M328 306 L348 346 L356 384" strokeWidth="1.15" strokeOpacity="0.5" />
                <path d="M295 338 L264 372 L250 408" strokeWidth="1.1" strokeOpacity="0.48" />
                <path d="M246 328 L204 340 L166 360" strokeWidth="1.1" strokeOpacity="0.48" />
                <path d="M222 293 L196 264 L164 254" strokeWidth="1.1" strokeOpacity="0.48" />
                <path d="M230 250 L238 208 L224 170" strokeWidth="1.1" strokeOpacity="0.48" />
                {/* Micro-fêlures concentriques irrégulières */}
                <path d="M264 268 L282 259 L298 266 L302 284 L293 300 L271 302 L259 289 Z" strokeWidth="0.9" strokeOpacity="0.4" />
                <path d="M248 256 L276 242 L308 249 L321 275 L310 311 L274 318 L243 306 Z" strokeWidth="0.95" strokeOpacity="0.42" />
                <path d="M230 239 L266 218 L328 230 L351 274 L332 336 L268 348 L220 321 Z" strokeWidth="0.85" strokeOpacity="0.34" />
              </g>

              {/* Filet brillant de réfraction (épaisseur de la tranche du verre cassé) */}
              <g
                fill="none"
                stroke="#ffffff"
                strokeOpacity="0.88"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M281 279 L271 259 L263 233 L250 197 L245 153" strokeWidth="1.25" />
                <path d="M281 279 L293 261 L307 237 L315 201 L337 159" strokeWidth="1.2" />
                <path d="M281 281 L303 274 L333 265 L369 261 L411 247" strokeWidth="1.25" />
                <path d="M281 281 L301 294 L329 307 L361 333 L397 359" strokeWidth="1.15" />
                <path d="M279 281 L264 301 L245 329 L227 369 L201 415" strokeWidth="1.2" />
                <path d="M279 279 L255 285 L221 292 L177 307" strokeWidth="1.15" />
                <path d="M279 279 L259 267 L229 249 L189 231" strokeWidth="1.15" />
              </g>

              {/* Trou étroit et logique (~22px) ajusté au diamètre de la tige */}
              <polygon
                points="270,273 279,268 290,272 292,283 285,291 273,290 268,281"
                fill="url(#epacAbyssHole)"
                stroke="#ffffff"
                strokeWidth="1.3"
                strokeOpacity="0.9"
              />

              {/* Petits éclats asymétriques repliés VERS L'UTILISATEUR autour du trou */}
              <g filter="url(#epacShardDrop)">
                <polygon
                  points="276,268 264,249 287,254"
                  fill="url(#epacShardLight)"
                  stroke="#ffffff"
                  strokeWidth="1.15"
                  strokeLinejoin="round"
                />
                <polygon
                  points="290,271 311,258 304,282"
                  fill="url(#epacShardShadow)"
                  stroke="#ffffff"
                  strokeWidth="1.15"
                  strokeLinejoin="round"
                />
                <polygon
                  points="291,288 309,306 284,310"
                  fill="url(#epacShardLight)"
                  stroke="#ffffff"
                  strokeWidth="1.15"
                  strokeLinejoin="round"
                />
                <polygon
                  points="274,291 261,312 254,286"
                  fill="url(#epacShardShadow)"
                  stroke="#ffffff"
                  strokeWidth="1.15"
                  strokeLinejoin="round"
                />
                <polygon
                  points="268,278 248,269 262,253"
                  fill="url(#epacShardLight)"
                  stroke="#ffffff"
                  strokeWidth="1.05"
                  strokeLinejoin="round"
                />
              </g>

              {/* Ombre portée douce sur la vitre sous la courte pointe qui émerge */}
              {crackStage !== "healing" ? (
                <ellipse
                  cx="305"
                  cy="312"
                  rx="13"
                  ry="36"
                  transform="rotate(-40 305 312)"
                  fill="rgba(10, 16, 26, 0.28)"
                  filter="url(#epacBehindGlassBlur)"
                />
              ) : null}
            </svg>

            {/* Couche 2 : Tige dorée en raccourci 3D, base ancrée à (280,280) et POINTE VERS VOS YEUX */}
            {crackStage !== "healing" ? (
              <div className="epac-branch-3d-wrap">
                <svg
                  viewBox="0 0 560 560"
                  className={`epac-stuck-branch stage-${crackStage}`}
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="epacStuckGold" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#fff6cf" />
                      <stop offset="38%" stopColor="#dfb553" />
                      <stop offset="76%" stopColor="#9a6f1d" />
                      <stop offset="100%" stopColor="#5a3b07" />
                    </linearGradient>
                    <linearGradient id="epacLeafFront" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#8a6219" />
                      <stop offset="100%" stopColor="#4d3408" />
                    </linearGradient>
                    <filter id="epacBranchNearShadow" x="-40%" y="-40%" width="180%" height="180%">
                      <feDropShadow dx="10" dy="18" stdDeviation="9" floodColor="#0b111b" floodOpacity="0.44" />
                    </filter>
                  </defs>

                  <g filter="url(#epacBranchNearShadow)">
                    {/* Corps conique : part fin de (278,278) dans le petit trou -> s'élargit jusqu'à la pointe vers l'oeil */}
                    <path
                      d="M276 278 L284 274 C318 298 348 328 382 376 L394 392 L364 374 C324 340 298 312 276 278 Z"
                      fill="url(#epacStuckGold)"
                      stroke="#4c3207"
                      strokeWidth="1.5"
                      strokeLinejoin="round"
                    />

                    {/* Feuilles en raccourci 3D : petites près de la vitre, GROS PLAN vers vos yeux */}
                    <g transform="translate(295 294) rotate(36) scale(0.76)">
                      <path d="M0 0 C16 -12 28 -10 26 6 C14 14 2 8 0 0 Z" fill="url(#epacStuckGold)" stroke="#4c3207" strokeWidth="1.1" />
                      <path d="M-2 2 C-14 16 -8 30 6 26 C12 14 6 4 -2 2 Z" fill="url(#epacLeafFront)" stroke="#4c3207" strokeWidth="1.1" />
                    </g>
                    <g transform="translate(320 318) rotate(38) scale(1.12)">
                      <path d="M0 0 C18 -13 31 -11 28 7 C15 16 2 9 0 0 Z" fill="url(#epacStuckGold)" stroke="#4c3207" strokeWidth="1.2" />
                      <path d="M-2 2 C-15 18 -9 33 7 28 C14 15 7 4 -2 2 Z" fill="url(#epacLeafFront)" stroke="#4c3207" strokeWidth="1.2" />
                    </g>
                    <g transform="translate(350 348) rotate(40) scale(1.5)">
                      <path d="M0 0 C18 -13 31 -11 28 7 C15 16 2 9 0 0 Z" fill="url(#epacStuckGold)" stroke="#4c3207" strokeWidth="1.2" />
                      <path d="M-2 2 C-15 18 -9 33 7 28 C14 15 7 4 -2 2 Z" fill="url(#epacStuckGold)" stroke="#4c3207" strokeWidth="1.2" />
                    </g>

                    {/* Pointe acérée d'acier doré au premier plan pointée droit vers l'utilisateur */}
                    <polygon
                      points="356,354 410,406 344,378 363,364"
                      fill="#fff5cc"
                      stroke="#5b3d08"
                      strokeWidth="1.4"
                      strokeLinejoin="round"
                    />
                    <line x1="363" y1="364" x2="410" y2="406" stroke="#9a6f1d" strokeWidth="1.6" />
                  </g>
                </svg>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
