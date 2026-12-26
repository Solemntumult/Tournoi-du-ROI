"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { LocalDateTime } from "@/components/LocalDateTime";

export function RegistrationForm({
  tournamentId,
  tournamentName,
  samplePlayer = null,
}: {
  tournamentId: string;
  tournamentName: string;
  samplePlayer?: {
    displayName: string;
    lichessUsernameDisplay: string;
  } | null;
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
      <section className="tdr-card border-win-border bg-win-soft/40 p-6 space-y-4 animate-reveal">
        <h2 className="font-display text-2xl font-semibold text-win">
          {autoStartInfo?.autoStarted
            ? "Inscription enregistrée — Le tournoi est lancé"
            : "Inscription enregistrée"}
        </h2>
        <p className="text-sm text-ink">
          <strong>{registered.displayName}</strong> est inscrit au tournoi{" "}
          <strong>{tournamentName}</strong> avec le compte Lichess{" "}
          <strong className="text-gold">
            @{registered.lichessUsernameDisplay}
          </strong>
          .
        </p>
        {autoStartInfo?.autoStarted ? (
          <p className="text-sm text-ink-secondary">
            Tous les joueurs sont inscrits : le tirage des poules et les matchs
            n°1 (toutes poules confondues) ont été lancés automatiquement
            {autoStartInfo.createdChallenges > 0
              ? ` (${autoStartInfo.createdChallenges} défis Lichess créés).`
              : "."}
          </p>
        ) : autoStartInfo?.waitingForStartAt ? (
          <p className="text-sm text-ink-secondary">
            Le tournoi est désormais complet. Le tirage des poules et les matchs
            démarreront automatiquement le{" "}
            <strong className="text-gold">
              <LocalDateTime iso={autoStartInfo.waitingForStartAt} />
            </strong>
            .
          </p>
        ) : null}
        {autoStartInfo?.roundOpenError ? (
          <p className="rounded-md border border-gold-border bg-gold-soft px-3 py-2 text-xs text-gold">
            Certains défis Lichess seront créés automatiquement au prochain
            rafraîchissement ({autoStartInfo.roundOpenError}).
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3 pt-2 text-sm">
          <Link
            href={`/t/${tournamentId}`}
            className="tdr-btn-primary px-4 py-2 text-sm"
          >
            Voir les poules et le classement
          </Link>
          {autoStartInfo?.autoStarted ? (
            <Link
              href={`/t/${tournamentId}/matchs`}
              className="tdr-btn-secondary px-4 py-2 text-sm"
            >
              Voir les matchs
            </Link>
          ) : null}
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="tdr-card p-6 space-y-5">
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
          placeholder={
            samplePlayer
              ? `Ex. ${samplePlayer.displayName}`
              : "Votre nom ou pseudo"
          }
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          className="tdr-input"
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
          placeholder={
            samplePlayer
              ? `Ex. ${samplePlayer.lichessUsernameDisplay}`
              : "Votre identifiant Lichess"
          }
          value={lichessUsername}
          onChange={(event) => setLichessUsername(event.target.value)}
          className="tdr-input"
        />
        <p className="text-xs text-ink-muted">
          Votre compte est vérifié automatiquement sur lichess.org. Chaque
          compte ne peut être inscrit qu&apos;une seule fois.
        </p>
      </div>

      {error ? (
        <p className="rounded-md border border-loss-border bg-loss-soft px-3.5 py-2.5 text-sm text-loss">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        className="tdr-btn-primary w-full px-4 py-2.5 text-sm"
      >
        {submitting ? "Vérification Lichess en cours..." : "S'inscrire"}
      </button>
    </form>
  );
}
