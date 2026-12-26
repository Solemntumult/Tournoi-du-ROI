"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ClubActor } from "@/lib/club-auth";

export function ClubAccessGate({
  actor,
  hasAccessCode,
  mode,
  contextLabel,
}: {
  actor: ClubActor | null;
  hasAccessCode: boolean;
  mode: "full-gate" | "inline-banner";
  contextLabel?: string;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [pseudo, setPseudo] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleUnlock(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/club/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName, pseudo, accessCode }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!res.ok) {
        setError(payload.error ?? "Accès refusé.");
        return;
      }
      setAccessCode("");
      router.refresh();
    } catch {
      setError("Erreur réseau. Réessayez.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    setLoading(true);
    try {
      await fetch("/api/club/session", { method: "DELETE" });
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  if (actor) {
    if (actor.isAdmin && actor.pseudo === "admin_epac") {
      return (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border-2 border-gold-border bg-gold-soft px-4 py-2.5 text-xs">
          <span className="font-medium text-ink">
            Connecté en tant que{" "}
            <strong className="text-gold">{actor.displayName}</strong> · Session
            Organisateur
          </span>
          <span className="font-semibold text-gold">Accès complet</span>
        </div>
      );
    }

    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-line-strong bg-card px-4 py-2.5 text-xs">
        <span className="text-ink-secondary">
          Membre connecté :{" "}
          <strong className="text-ink">{actor.displayName}</strong>{" "}
          <span className="text-gold">· @{actor.pseudo}</span>
        </span>
        {!actor.isAdmin ? (
          <button
            type="button"
            disabled={loading}
            onClick={handleLogout}
            className="tdr-btn-secondary tdr-btn-sm"
          >
            Changer de membre
          </button>
        ) : null}
      </div>
    );
  }

  if (!hasAccessCode) {
    return (
      <section className="tdr-card p-6 space-y-3">
        <p className="tdr-label text-gold">Espace Club EPAC</p>
        <h2 className="font-display text-2xl font-semibold text-ink">
          Pass Club non configuré
        </h2>
        <p className="tdr-desc">
          L&apos;organisateur doit définir un code d&apos;accès du club dans{" "}
          <strong>Administration</strong> avant l&apos;ouverture de{" "}
          {contextLabel ?? "cet espace"}.
        </p>
      </section>
    );
  }

  const formContent = (
    <form onSubmit={handleUnlock} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <label htmlFor="club-name" className="tdr-label">
            Nom / Prénom
          </label>
          <input
            id="club-name"
            type="text"
            required
            minLength={2}
            maxLength={50}
            placeholder="Ex. Kossi Mensah"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="tdr-input"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="club-pseudo" className="tdr-label">
            Pseudo ou identifiant Lichess
          </label>
          <input
            id="club-pseudo"
            type="text"
            required
            minLength={2}
            maxLength={30}
            placeholder="Ex. KossiEPAC"
            value={pseudo}
            onChange={(e) => setPseudo(e.target.value)}
            className="tdr-input"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="club-code" className="tdr-label">
            Pass Club EPAC
          </label>
          <input
            id="club-code"
            type="password"
            required
            placeholder="Code partagé sur WhatsApp"
            value={accessCode}
            onChange={(e) => setAccessCode(e.target.value)}
            className="tdr-input"
          />
        </div>
      </div>

      {error ? <p className="tdr-note tdr-note-ko">{error}</p> : null}

      <div className="flex flex-wrap justify-end">
        <button type="submit" disabled={loading} className="tdr-btn-primary">
          {loading ? "Vérification..." : "Déverrouiller l'espace club"}
        </button>
      </div>
    </form>
  );

  if (mode === "inline-banner") {
    return (
      <details className="tdr-sec">
        <summary>
          <span>Connexion membre · Pass Club EPAC</span>
          <span className="tdr-sec-meta on">
            Requis pour publier, voter ou commenter
          </span>
        </summary>
        <div className="tdr-sec-body">{formContent}</div>
      </details>
    );
  }

  return (
    <section className="mx-auto max-w-2xl rounded-[14px] border-2 border-line-strong bg-card p-6 sm:p-8 space-y-5 shadow-sm animate-reveal">
      <div className="space-y-2 border-b border-line pb-4">
        <p className="tdr-label text-gold">Espace privé · Club d&apos;échecs de l&apos;EPAC</p>
        <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
          Accès réservé aux membres du club
        </h2>
        <p className="tdr-desc">
          Entrez votre nom, votre pseudo et le <strong>Pass Club EPAC</strong>{" "}
          partagé sur WhatsApp pour accéder à {contextLabel ?? "cet espace"}.
          Une seule saisie suffit pour 30 jours.
        </p>
      </div>
      {formContent}
    </section>
  );
}
