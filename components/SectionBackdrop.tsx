"use client";

import { usePathname } from "next/navigation";

function resolveSectionBackground(pathname: string): {
  src: string;
  isPerspectiveFloor: boolean;
} | null {
  if (pathname === "/") {
    return {
      src: "/chessboard-perspective-bg.png",
      isPerspectiveFloor: true,
    };
  }
  if (
    pathname === "/tournois" ||
    pathname.startsWith("/t/") ||
    pathname === "/roi-du-mois"
  ) {
    return { src: "/cards/card-tournois.png", isPerspectiveFloor: false };
  }
  if (pathname === "/ligue" || pathname.startsWith("/ligue/")) {
    return { src: "/cards/card-ligue.png", isPerspectiveFloor: false };
  }
  if (pathname === "/duels" || pathname.startsWith("/duels/")) {
    return { src: "/cards/card-duels.png", isPerspectiveFloor: false };
  }
  if (pathname === "/parties" || pathname.startsWith("/parties/")) {
    return { src: "/cards/card-parties.png", isPerspectiveFloor: false };
  }
  if (pathname === "/blog" || pathname.startsWith("/blog/")) {
    return { src: "/cards/card-blog.png", isPerspectiveFloor: false };
  }
  if (pathname === "/tchat" || pathname.startsWith("/tchat/")) {
    return { src: "/cards/card-tchat.png", isPerspectiveFloor: false };
  }
  return null;
}

export function SectionBackdrop() {
  const pathname = usePathname();
  const bg = resolveSectionBackground(pathname);
  if (!bg) return null;

  if (bg.isPerspectiveFloor) {
    return <div className="epac-perspective-board-bg" aria-hidden="true" />;
  }

  return (
    <div className="epac-section-backdrop" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={bg.src} alt="" className="epac-section-backdrop-img" />
    </div>
  );
}
