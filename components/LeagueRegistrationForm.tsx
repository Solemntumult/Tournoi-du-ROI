"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function LeagueRegistrationForm({
  leagueId,
  leagueName,
  reigningKingUsername,
  samplePlayer = null,
}: {
  leagueId: string;
  leagueName: string;
  reigningKingUsername: string | null;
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
    autoStarted: boolean;
    totalRounds: number;
  } | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch(`/api/leagues/${leagueId}/register`, {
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
        totalRounds?: number;
      };

      if (!response.ok || !payload.player) {
        setError(payload.error ?? "Impossible de finaliser l'inscription.");
        return;
      }

      setRegistered({
        displayName: payload.player.displayName,
        lichessUsernameDisplay: payload.player.lichessUsernameDisplay,
        autoStarted: Boolean(payload.autoStarted),
        totalRounds: payload.totalRounds ?? 0,
      });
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
          {registered.autoStarted
            ? "Inscription enregistrée — Le calendrier est généré"
            : "Inscription enregistrée"}
        </h2>
        <p className="tdr-desc text-ink">
          <strong>{registered.displayName}</strong> est inscrit à{" "}
          <strong>{leagueName}</strong> avec le compte Lichess{" "}
          <strong className="text-gold">
            @{registered.lichessUsernameDisplay}
          </strong>
          .
        </p>
        {registered.autoStarted ? (
          <p className="tdr-desc">
            Les {registered.totalRounds} journées aller-retour ont été
            planifiées.
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3 pt-2">
          <Link href={`/ligue/${leagueId}`} className="tdr-btn-primary">
            Voir le classement et le calendrier
          </Link>
          <Link
            href={`/ligue/${leagueId}/joueur/${encodeURIComponent(
              registered.lichessUsernameDisplay.toLowerCase()
            )}`}
            className="tdr-btn-secondary"
          >
            Ma fiche joueur
          </Link>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="tdr-card p-6 space-y-5">
      {reigningKingUsername ? (
        <p className="tdr-note text-xs">
          Le Roi en titre (
          <strong className="text-gold">@{reigningKingUsername}</strong>) est
          qualifié d&apos;office pour le Duel final et ne participe pas à la
          Ligue.
        </p>
      ) : null}

      <div className="space-y-2">
        <label htmlFor="league-display-name" className="tdr-label">
          Nom affiché
        </label>
        <input
          id="league-display-name"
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
      </div>

      <div className="space-y-2">
        <label htmlFor="league-lichess-username" className="tdr-label">
          Identifiant Lichess
        </label>
        <input
          id="league-lichess-username"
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
        <p className="text-xs leading-relaxed text-ink-muted">
          Compte vérifié automatiquement sur lichess.org.
        </p>
      </div>

      {error ? <p className="tdr-note tdr-note-ko">{error}</p> : null}

      <button type="submit" disabled={submitting} className="tdr-btn-primary w-full">
        {submitting ? "Vérification Lichess en cours..." : "Rejoindre la ligue"}
      </button>
    </form>
  );
}
