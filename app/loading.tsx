import Link from "next/link";

export default function AppLoading() {
  return (
    <div
      className="flex min-h-[52vh] flex-col items-center justify-center gap-4 text-center animate-reveal"
      role="status"
      aria-live="polite"
    >
      <div className="relative h-12 w-12">
        <div className="absolute inset-0 rounded-full border-2 border-gold-soft" />
        <div className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-gold" />
      </div>
      <div className="space-y-1">
        <p className="font-display text-xl font-semibold text-ink">
          Chargement en cours...
        </p>
        <p className="text-xs text-ink-muted">
          Préparation des données du Club d&apos;échecs de l&apos;EPAC
        </p>
      </div>
      <Link
        href="/"
        className="text-xs font-medium text-gold hover:underline sr-only"
      >
        Retour à l&apos;accueil
      </Link>
    </div>
  );
}
