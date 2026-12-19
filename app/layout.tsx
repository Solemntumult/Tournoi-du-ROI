import type { Metadata } from "next";
import { Cormorant_Garamond, Inter } from "next/font/google";
import "./globals.css";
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
  title: "Tournoi du Roi — Club d'échecs d'Epac",
  description:
    "Plateforme de gestion de tournois d'échecs (phase de poules et élimination directe) connectée à Lichess.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className={`${inter.variable} ${cormorant.variable}`}>
      <body className="min-h-screen font-sans bg-page text-ink flex flex-col">
        <SiteHeader />

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
          {children}
        </main>

        <footer className="border-t border-line bg-surface/60">
          <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-6 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <span className="font-medium text-ink-secondary">
              Club d&apos;échecs d&apos;Epac
            </span>
            <span>Année 2026-2027</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
