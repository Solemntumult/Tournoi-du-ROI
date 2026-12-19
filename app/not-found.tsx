import Link from "next/link";
import { ArrowLeftIcon } from "@/components/ChessIcons";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-20 text-center space-y-5 animate-reveal">
      <p className="font-display text-6xl font-semibold text-gold tabular-nums">
        404
      </p>
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink">
          Page introuvable
        </h1>
        <p className="text-sm text-ink-secondary">
          Le tournoi, le joueur ou la page demandée n&apos;existe pas ou a été
          supprimé.
        </p>
      </div>
      <div className="pt-2">
        <Link href="/" className="tdr-btn-primary px-5 py-2.5 text-sm">
          <ArrowLeftIcon className="h-4 w-4" />
          <span>Retour aux tournois</span>
        </Link>
      </div>
    </div>
  );
}
