import type { Metadata } from "next";
import { Inter } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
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
    <html lang="fr" className={inter.variable}>
      <body className="min-h-screen font-sans bg-page text-ink flex flex-col">
        <header className="border-b border-line bg-surface">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
            <Link
              href="/"
              className="text-lg font-semibold tracking-tight text-ink hover:text-accent transition-colors"
            >
              Tournoi du Roi
            </Link>
            <nav className="flex items-center gap-5 text-sm">
              <Link
                href="/"
                className="text-ink-secondary hover:text-ink transition-colors"
              >
                Tournois
              </Link>
              <Link
                href="/admin"
                className="text-ink-secondary hover:text-ink transition-colors"
              >
                Administration
              </Link>
            </nav>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
          {children}
        </main>

        <footer className="border-t border-line bg-surface">
          <div className="mx-auto flex max-w-5xl flex-col gap-1 px-4 py-5 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <span>Club d&apos;échecs d&apos;Epac</span>
            <span>Année 2026-2027</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
