"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  CloseIcon,
  LightbulbIcon,
  MenuIcon,
  SettingsIcon,
} from "@/components/ChessIcons";
import { HeaderGuideModal } from "@/components/HeaderGuideModal";
import { HeaderSettingsModal } from "@/components/HeaderSettingsModal";

const BASE_NAV_ITEMS = [
  { href: "/tournois", label: "Tournois" },
  { href: "/ligue", label: "Ligue" },
  { href: "/duels", label: "Duels" },
  { href: "/roi-du-mois", label: "Roi du Mois" },
  { href: "/parties", label: "Parties" },
  { href: "/blog", label: "Blog" },
  { href: "/tchat", label: "Tchat" },
];

export function SiteHeader({
  showAdminNav = false,
}: {
  showAdminNav?: boolean;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const navItems = showAdminNav
    ? [...BASE_NAV_ITEMS, { href: "/admin", label: "Admin" }]
    : BASE_NAV_ITEMS;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const isActive = (href: string) => {
    if (href === "/tournois") {
      return pathname === "/tournois" || pathname.startsWith("/t/");
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-line/80 bg-card/88 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 lg:gap-14 px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="group inline-flex shrink-0 items-center gap-3 text-ink hover:text-gold transition-colors"
            onClick={() => setMenuOpen(false)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo-epac.png"
              alt="Logo Club d'échecs de l'EPAC"
              width={40}
              height={40}
              className="h-9 w-9 sm:h-10 sm:w-10 object-contain transition-transform duration-200 group-hover:scale-105"
            />
            <span className="font-display text-lg font-bold tracking-wide sm:text-xl lg:text-2xl whitespace-nowrap">
              Club d&apos;échecs de l&apos;EPAC
            </span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {/* Navigation bureau */}
            <nav
              aria-label="Navigation principale"
              className="hidden items-center gap-1 lg:flex"
            >
              {navItems.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`relative whitespace-nowrap rounded-[10px] px-2.5 xl:px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? "bg-gradient-to-r from-gold-soft to-gold-soft/50 text-gold font-semibold"
                        : "text-ink-secondary hover:bg-surface hover:text-ink"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            {/* Icône paramètres : logo, sons & alertes */}
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setGuideOpen(false);
                setSettingsOpen(true);
              }}
              aria-label="Paramètres du site"
              title="Paramètres"
              className="tdr-btn-icon"
            >
              <SettingsIcon className="h-[18px] w-[18px]" />
            </button>

            {/* Icône lampe : guide et règles */}
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setSettingsOpen(false);
                setGuideOpen(true);
              }}
              aria-label="Guide et règles du club"
              title="Guide et règles"
              className="tdr-btn-icon text-gold border-gold-border bg-gold-soft hover:bg-gold/20"
            >
              <LightbulbIcon className="h-[18px] w-[18px]" />
            </button>

            {/* Bouton menu mobile / tablette */}
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              aria-label={menuOpen ? "Fermer le menu" : "Ouvrir le menu"}
              className="tdr-btn-icon lg:hidden"
            >
              {menuOpen ? (
                <CloseIcon className="h-5 w-5" />
              ) : (
                <MenuIcon className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>

        {/* Menu déroulant mobile / tablette */}
        {menuOpen ? (
          <nav
            id="mobile-nav"
            aria-label="Navigation mobile"
            className="border-t border-line bg-surface px-4 py-3 lg:hidden animate-reveal"
          >
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {navItems.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={`rounded-[10px] px-3.5 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? "bg-gold-soft text-gold font-semibold"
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

      {guideOpen ? (
        <HeaderGuideModal onClose={() => setGuideOpen(false)} />
      ) : null}

      {settingsOpen ? (
        <HeaderSettingsModal onClose={() => setSettingsOpen(false)} />
      ) : null}
    </>
  );
}
