"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { LocalDateTime } from "@/components/LocalDateTime";

export function RegistrationForm({
  tournamentId,
  tournamentName,
}: {
  tournamentId: string;
  tournamentName: string;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [lichessUsername, setLichessUsername] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registered, setRegistered] = useState<{
    displayName: string;
    lichessUsernameDisplay: string;
  } | null>(null);
  const [autoStartInfo, setAutoStartInfo] = useState<{
    autoStarted: boolean;
    waitingForStartAt: string | null;
    createdChallenges: number;
    roundOpenError: string | null;
  } | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch(`/api/tournaments/${tournamentId}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName, lichessUsername }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        player?: {
          displayName: string;
          lichessUsernameDisplay: string;
        };
        autoStarted?: boolean;
        waitingForStartAt?: string | null;
        createdChallenges?: number;
        roundOpenError?: string | null;
      };

      if (!response.ok || !payload.player) {
        setError(payload.error ?? "Impossible de finaliser l'inscription.");
        return;
      }

      setRegistered(payload.player);
      if (payload.autoStarted || payload.waitingForStartAt) {
        setAutoStartInfo({
          autoStarted: Boolean(payload.autoStarted),
          waitingForStartAt: payload.waitingForStartAt ?? null,
          createdChallenges: payload.createdChallenges ?? 0,
          roundOpenError: payload.roundOpenError ?? null,
        });
      }
      setDisplayName("");
      setLichessUsername("");
      router.refresh();
    } catch {
      setError("Erreur réseau. Veuillez réessayer.");
    } finally {
      setSubmitting(false);
    }
  }

  if (registered) {
    return (
      <section className="rounded-lg border border-emerald-200 bg-emerald-50 p-6 space-y-3">
        <h2 className="text-base font-semibold text-emerald-950">
          {autoStartInfo?.autoStarted
            ? "Inscription enregistrée — Le tournoi est lancé"
            : "Inscription enregistrée"}
        </h2>
        <p className="text-sm text-emerald-900">
          <strong>{registered.displayName}</strong> est inscrit au tournoi{" "}
          <strong>{tournamentName}</strong> avec le compte Lichess{" "}
          <strong>{registered.lichessUsernameDisplay}</strong>.
        </p>
        {autoStartInfo?.autoStarted ? (
          <p className="text-sm text-emerald-900">
            Tous les joueurs sont inscrits : le tirage des poules et les matchs
            de la journée n°1 ont été lancés automatiquement
            {autoStartInfo.createdChallenges > 0
              ? ` (${autoStartInfo.createdChallenges} défis Lichess créés).`
              : "."}
          </p>
        ) : autoStartInfo?.waitingForStartAt ? (
          <p className="text-sm text-emerald-900">
            Le tournoi est désormais complet. Le tirage des poules et les matchs
            démarreront automatiquement le{" "}
            <strong>
              <LocalDateTime iso={autoStartInfo.waitingForStartAt} />
            </strong>
            .
          </p>
        ) : null}
        {autoStartInfo?.roundOpenError ? (
          <p className="text-xs text-amber-900">
            Certains défis Lichess seront créés automatiquement au prochain
            rafraîchissement ({autoStartInfo.roundOpenError}).
          </p>
        ) : null}
        <div className="flex flex-wrap gap-4 pt-1 text-sm">
          <Link
            href={`/t/${tournamentId}`}
            className="font-medium text-accent underline underline-offset-4 hover:text-accent-hover"
          >
            Voir les poules et le classement
          </Link>
          {autoStartInfo?.autoStarted ? (
            <Link
              href={`/t/${tournamentId}/matchs`}
              className="font-medium text-accent underline underline-offset-4 hover:text-accent-hover"
            >
              Voir les matchs
            </Link>
          ) : null}
        </div>
      </section>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-line bg-surface p-6 space-y-4"
    >
      <div className="space-y-1.5">
        <label
          htmlFor="display-name"
          className="block text-sm font-medium text-ink"
        >
          Nom affiché
        </label>
        <input
          id="display-name"
          type="text"
          required
          minLength={2}
          maxLength={50}
          placeholder="Ex. Jean Dupont"
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent"
        />
        <p className="text-xs text-ink-muted">
          Nom visible dans les poules, les matchs et le classement.
        </p>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="lichess-username"
          className="block text-sm font-medium text-ink"
        >
          Identifiant Lichess
        </label>
        <input
          id="lichess-username"
          type="text"
          required
          minLength={2}
          maxLength={30}
          placeholder="Ex. MagnusCarlsen"
          value={lichessUsername}
          onChange={(event) => setLichessUsername(event.target.value)}
          className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent"
        />
        <p className="text-xs text-ink-muted">
          Votre compte est vérifié automatiquement sur lichess.org. Chaque
          compte ne peut être inscrit qu&apos;une seule fois.
        </p>
      </div>

      {error ? (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-60 transition-colors"
      >
        {submitting ? "Vérification Lichess en cours..." : "S'inscrire"}
      </button>
    </form>
  );
}
