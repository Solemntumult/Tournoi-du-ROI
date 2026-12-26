import type { Metadata } from "next";
import { Cormorant_Garamond, Inter } from "next/font/google";
import { isAdminAuthenticated } from "@/lib/auth";
import { loadPublicClubSettings } from "@/lib/club-auth";
import "./globals.css";
import { CursorHalo } from "@/components/CursorHalo";
import { ScrollFadeController } from "@/components/ScrollFadeController";
import { SectionBackdrop } from "@/components/SectionBackdrop";
import { SiteHeader } from "@/components/SiteHeader";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-cormorant",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Club d'échecs de l'EPAC — Tournois, Parties & Blog",
  description:
    "Plateforme du Club d'échecs de l'EPAC : Tournoi du Roi, Ligue des Challengers, partage de parties, blog et tchat des membres.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [clubSettings, adminAuthed] = await Promise.all([
    loadPublicClubSettings(),
    isAdminAuthenticated().catch(() => false),
  ]);
  const showAdminNav = adminAuthed || process.env.NODE_ENV !== "production";

  return (
    <html lang="fr" className={`${inter.variable} ${cormorant.variable}`}>
      <body className="min-h-screen font-sans bg-page text-ink flex flex-col">
        <SectionBackdrop />
        <CursorHalo />
        <ScrollFadeController />
        <SiteHeader showAdminNav={showAdminNav} />

        <main className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-3.5 py-4 sm:px-6 sm:py-5 lg:px-8">
          {children}
        </main>

        <footer className="relative z-10 border-t border-line/80 bg-card/85 backdrop-blur-sm">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-3.5 text-xs leading-relaxed text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <span className="font-medium text-ink-secondary">
              Club d&apos;échecs de l&apos;EPAC
            </span>

            <div className="flex flex-wrap items-center gap-4">
              {clubSettings.whatsappGroupUrl ? (
                <a
                  href={clubSettings.whatsappGroupUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-gold hover:underline"
                >
                  Groupe WhatsApp
                </a>
              ) : null}
              {clubSettings.whatsappChannelUrl ? (
                <a
                  href={clubSettings.whatsappChannelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-gold hover:underline"
                >
                  Chaîne WhatsApp
                </a>
              ) : null}
              <span>Année 2026-2027</span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
