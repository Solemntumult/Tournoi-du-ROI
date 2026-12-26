"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { AdminClubSettings } from "@/lib/club-auth";

export function AdminClubSection({
  settings,
}: {
  settings: AdminClubSettings;
}) {
  const router = useRouter();
  const [clubAccessCode, setClubAccessCode] = useState(
    settings.clubAccessCode ?? ""
  );
  const [communityPublicRead, setCommunityPublicRead] = useState(
    settings.communityPublicRead
  );
  const [whatsappGroupUrl, setWhatsappGroupUrl] = useState(
    settings.whatsappGroupUrl ?? ""
  );
  const [whatsappChannelUrl, setWhatsappChannelUrl] = useState(
    settings.whatsappChannelUrl ?? ""
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      const res = await fetch("/api/admin/club-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clubAccessCode: clubAccessCode.trim() || null,
          communityPublicRead,
          whatsappGroupUrl: whatsappGroupUrl.trim() || null,
          whatsappChannelUrl: whatsappChannelUrl.trim() || null,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!res.ok) {
        setFeedback({
          kind: "err",
          text: payload.error ?? "Impossible d'enregistrer les paramètres.",
        });
        return;
      }
      setFeedback({
        kind: "ok",
        text: "Paramètres du Club EPAC enregistrés.",
      });
      router.refresh();
    } catch {
      setFeedback({ kind: "err", text: "Erreur réseau. Veuillez réessayer." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-4 border-t-2 border-line pt-10">
      <div className="space-y-1">
        <p className="tdr-label text-gold">Espace communautaire EPAC</p>
        <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
          Pass Club, Blog, Parties &amp; WhatsApp
        </h2>
      </div>

      <details className="tdr-sec">
        <summary>
          <span>Configurer l&apos;accès Club EPAC &amp; les liens WhatsApp</span>
          <span className="tdr-sec-meta on">
            {communityPublicRead ? "Mode A1 · lecture publique" : "Mode A2 · 100 % privé"}
            {settings.hasAccessCode ? " · Pass actif" : " · Pass non défini"}
          </span>
        </summary>

        <div className="tdr-sec-body space-y-5">
          <form onSubmit={handleSave} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="admin-club-code" className="tdr-label">
                  Pass Club EPAC · code d&apos;accès membres
                </label>
                <input
                  id="admin-club-code"
                  type="text"
                  maxLength={80}
                  placeholder="Ex. EPAC-ECHECS-2026"
                  value={clubAccessCode}
                  onChange={(e) => setClubAccessCode(e.target.value)}
                  className="tdr-input"
                />
                <p className="text-xs text-ink-muted">
                  Code partagé dans le groupe WhatsApp du club · minimum 4
                  caractères.
                </p>
              </div>

              <div className="space-y-1.5">
                <span className="tdr-label">Visibilité de l&apos;espace club</span>
                <label className="flex items-start gap-2.5 rounded-[9px] border-2 border-line bg-surface px-3.5 py-2.5 text-xs text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={communityPublicRead}
                    onChange={(e) => setCommunityPublicRead(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-gold"
                  />
                  <span>
                    Autoriser la lecture publique du Blog et des Parties · mode A1.
                    Décoché par défaut : <strong>Mode A2 · 100 % privé</strong>.
                  </span>
                </label>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="admin-wa-group" className="tdr-label">
                  Lien Groupe WhatsApp · optionnel
                </label>
                <input
                  id="admin-wa-group"
                  type="url"
                  placeholder="https://chat.whatsapp.com/..."
                  value={whatsappGroupUrl}
                  onChange={(e) => setWhatsappGroupUrl(e.target.value)}
                  className="tdr-input"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="admin-wa-channel" className="tdr-label">
                  Lien Chaîne WhatsApp · optionnel
                </label>
                <input
                  id="admin-wa-channel"
                  type="url"
                  placeholder="https://whatsapp.com/channel/..."
                  value={whatsappChannelUrl}
                  onChange={(e) => setWhatsappChannelUrl(e.target.value)}
                  className="tdr-input"
                />
              </div>
            </div>

            {feedback ? (
              <p
                className={
                  feedback.kind === "ok"
                    ? "tdr-note tdr-note-ok text-win"
                    : "tdr-note tdr-note-ko"
                }
              >
                {feedback.text}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <Link href="/parties" className="tdr-btn-secondary tdr-btn-sm">
                  Retour sur les parties
                </Link>
                <Link href="/blog" className="tdr-btn-secondary tdr-btn-sm">
                  Blog / Modération
                </Link>
                <Link href="/tchat" className="tdr-btn-secondary tdr-btn-sm">
                  Tchat / Modération
                </Link>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="tdr-btn-primary"
              >
                {saving ? "Enregistrement..." : "Enregistrer les réglages"}
              </button>
            </div>
          </form>
        </div>
      </details>
    </section>
  );
}
