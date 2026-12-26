"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AdminLoginForm({ configured }: { configured: boolean }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };

      if (!response.ok) {
        setError(payload.error ?? "Connexion impossible.");
        return;
      }

      setPassword("");
      router.refresh();
    } catch {
      setError("Erreur réseau. Veuillez réessayer.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-6 animate-reveal">
      <section className="space-y-2 border-b-2 border-line pb-5">
        <p className="tdr-label text-gold">Espace organisateur</p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          Administration
        </h1>
        <p className="tdr-desc">
          Connectez-vous pour piloter les compétitions.
        </p>
      </section>

      {!configured ? (
        <section className="tdr-card p-5 text-sm leading-relaxed text-ink-secondary">
          L&apos;authentification administrateur n&apos;est pas encore
          configurée. Renseignez{" "}
          <code className="rounded border border-line bg-surface px-1.5 py-0.5 text-xs text-ink">
            ADMIN_PASSWORD
          </code>{" "}
          et{" "}
          <code className="rounded border border-line bg-surface px-1.5 py-0.5 text-xs text-ink">
            SESSION_SECRET
          </code>{" "}
          dans l&apos;environnement serveur.
        </section>
      ) : (
        <form onSubmit={handleSubmit} className="tdr-card p-6 space-y-5">
          <div className="space-y-2">
            <label htmlFor="admin-password" className="tdr-label">
              Mot de passe organisateur
            </label>
            <input
              id="admin-password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="tdr-input"
            />
          </div>

          {error ? <p className="tdr-note tdr-note-ko">{error}</p> : null}

          <button
            type="submit"
            disabled={submitting}
            className="tdr-btn-primary w-full"
          >
            {submitting ? "Connexion..." : "Se connecter"}
          </button>
        </form>
      )}
    </div>
  );
}
