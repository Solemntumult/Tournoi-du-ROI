"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CloseIcon, CrownIcon, MenuIcon } from "@/components/ChessIcons";

const NAV_ITEMS = [
  { href: "/", label: "Tournois" },
  { href: "/ligue", label: "Ligue" },
  { href: "/duels", label: "Duels" },
  { href: "/roi-du-mois", label: "Le Roi du Mois" },
  { href: "/admin", label: "Administration" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const isActive = (href: string) => {
    if (href === "/") {
      return pathname === "/" || pathname.startsWith("/t/");
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-card/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="group inline-flex items-center gap-2.5 text-ink hover:text-gold transition-colors"
          onClick={() => setMenuOpen(false)}
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-md border border-gold-border bg-gold-soft text-gold transition-colors group-hover:bg-gold/20">
            <CrownIcon className="h-5 w-5" />
          </span>
          <span className="font-display text-xl font-semibold tracking-wide sm:text-2xl">
            Tournoi du Roi
          </span>
        </Link>

        {/* Navigation bureau */}
        <nav
          aria-label="Navigation principale"
          className="hidden items-center gap-1 sm:flex"
        >
          {NAV_ITEMS.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`relative rounded-md px-3.5 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "text-gold"
                    : "text-ink-secondary hover:bg-surface hover:text-ink"
                }`}
              >
                {item.label}
                {active ? (
                  <span className="absolute inset-x-3.5 -bottom-[17px] h-[2px] bg-gold" />
                ) : null}
              </Link>
            );
          })}
        </nav>

        {/* Bouton menu mobile */}
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          aria-label={menuOpen ? "Fermer le menu" : "Ouvrir le menu"}
          className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-line bg-card text-ink-secondary hover:border-line-strong hover:text-ink sm:hidden transition-colors"
        >
          {menuOpen ? (
            <CloseIcon className="h-5 w-5" />
          ) : (
            <MenuIcon className="h-5 w-5" />
          )}
        </button>
      </div>

      {/* Menu déroulant mobile */}
      {menuOpen ? (
        <nav
          id="mobile-nav"
          aria-label="Navigation mobile"
          className="border-t border-line bg-surface px-4 py-3 sm:hidden animate-reveal"
        >
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMenuOpen(false)}
                  className={`rounded-md px-3 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-gold-soft text-gold border border-gold-border"
                      : "text-ink-secondary hover:bg-card hover:text-ink"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      ) : null}
    </header>
  );
}
