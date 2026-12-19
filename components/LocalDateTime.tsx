"use client";

/**
 * Formate une date ISO dans le fuseau horaire local du navigateur
 * (évite le décalage UTC des fonctions serverless Vercel).
 */
export function LocalDateTime({ iso }: { iso: string }) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;

  const formatted = new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);

  return <span suppressHydrationWarning>{formatted}</span>;
}
