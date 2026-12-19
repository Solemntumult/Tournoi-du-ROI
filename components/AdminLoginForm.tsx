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
    <div className="mx-auto max-w-md space-y-6">
      <section className="space-y-2 border-b border-line pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          Administration
        </h1>
        <p className="text-sm text-ink-secondary">
          Connectez-vous avec le mot de passe organisateur pour gérer les
          tournois.
        </p>
      </section>

      {!configured ? (
        <section className="rounded-lg border border-line-strong bg-surface p-5 text-sm text-ink-secondary leading-relaxed">
          L&apos;authentification administrateur n&apos;est pas encore
          configurée. Renseignez{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-ink">
            ADMIN_PASSWORD
          </code>{" "}
          et{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-ink">
            SESSION_SECRET
          </code>{" "}
          dans l&apos;environnement serveur.
        </section>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-line bg-surface p-6 space-y-4"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="admin-password"
              className="block text-sm font-medium text-ink"
            >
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
              className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent"
            />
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
            {submitting ? "Connexion..." : "Se connecter"}
          </button>
        </form>
      )}
    </div>
  );
}
