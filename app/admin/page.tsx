import Link from "next/link";

export default function AdminPlaceholderPage() {
  return (
    <div className="space-y-6">
      <section className="space-y-2 border-b border-line pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          Administration
        </h1>
        <p className="text-sm text-ink-secondary">
          Espace réservé à l&apos;organisateur du tournoi.
        </p>
      </section>

      <section className="rounded-lg border border-line bg-surface p-6 space-y-3">
        <p className="text-sm text-ink-secondary">
          L&apos;authentification administrateur et la création de tournois
          seront activées à l&apos;étape 3 (après validation de l&apos;étape 1
          et du prototype Lichess à l&apos;étape 2).
        </p>
        <Link
          href="/"
          className="inline-flex text-sm font-medium text-accent underline underline-offset-4 hover:text-accent-hover"
        >
          Retour aux tournois
        </Link>
      </section>
    </div>
  );
}
