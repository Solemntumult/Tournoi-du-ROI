import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">
        Page introuvable
      </h1>
      <p className="text-sm text-ink-secondary">
        Le tournoi, le joueur ou la page demandée n&apos;existe pas ou a été
        supprimé.
      </p>
      <Link
        href="/"
        className="inline-flex rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover transition-colors"
      >
        Retour aux tournois
      </Link>
    </div>
  );
}
