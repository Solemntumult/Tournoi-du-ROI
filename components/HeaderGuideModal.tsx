"use client";

import { useEffect } from "react";
import { CloseIcon, LightbulbIcon } from "@/components/ChessIcons";

export function HeaderGuideModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="tdr-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tdr-guide-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="tdr-modal space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-gold-border bg-gold-soft text-gold">
              <LightbulbIcon className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="tdr-guide-title"
                className="font-display text-2xl font-bold text-ink leading-tight"
              >
                Guide &amp; Règles
              </h2>
              <p className="text-xs text-ink-muted">
                Tout le fonctionnement de la plateforme en un coup d&apos;œil.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le guide"
            className="tdr-btn-icon shrink-0"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Sections dépliables épurées */}
        <div className="space-y-3">
          <details className="tdr-sec" open>
            <summary>
              <span>Jouer sur Lichess &amp; Absences</span>
              <span className="tdr-sec-meta on">Forfait 1 min</span>
            </summary>
            <div className="tdr-sec-body space-y-2.5 text-sm leading-relaxed text-ink-secondary">
              <p>
                Aucune connexion sur ce site n&apos;est nécessaire pour jouer :
                connectez-vous simplement à votre compte sur{" "}
                <strong className="text-ink">lichess.org</strong> puis cliquez
                sur le lien de votre match.
              </p>
              <p>
                Chaque lien est restreint aux deux joueurs concernés. Les scores
                et classements se mettent à jour automatiquement après la
                partie.
              </p>
              <p>
                Si un joueur reste hors ligne plus d&apos;
                <strong className="text-ink">1 minute</strong> alors que son
                adversaire est connecté sur Lichess, la victoire par forfait est
                prononcée automatiquement. Les réglages de sons et
                d&apos;alertes se trouvent dans l&apos;engrenage Paramètres.
              </p>
            </div>
          </details>

          <details className="tdr-sec">
            <summary>
              <span>Tournoi du Roi · Poules et phase finale</span>
              <span className="tdr-sec-meta">3 / 1 / 0 · Séries de 3</span>
            </summary>
            <div className="tdr-sec-body space-y-2.5 text-sm leading-relaxed text-ink-secondary">
              <p>
                <strong className="text-ink">Poules :</strong> chaque joueur
                affronte tous les autres de sa poule. Victoire{" "}
                <strong className="text-ink">3 pts</strong>, nulle{" "}
                <strong className="text-ink">1 pt</strong>, défaite{" "}
                <strong className="text-ink">0 pt</strong>. Départage : points,
                confrontation directe, victoires, puis décision de
                l&apos;organisateur.
              </p>
              <p>
                <strong className="text-ink">Tableau :</strong>{" "}
                <span className="text-ink">J</span> joués ·{" "}
                <span className="text-ink">V</span> victoires ·{" "}
                <span className="text-ink">N</span> nulles ·{" "}
                <span className="text-ink">D</span> défaites ·{" "}
                <span className="text-ink">Pts</span> points.
              </p>
              <p>
                <strong className="text-ink">Phase finale :</strong> séries en 3
                parties — <span className="text-ink">1 / 0,5 / 0</span> — avec
                arrêt anticipé dès que l&apos;écart est décisif. En cas
                d&apos;égalité, un <strong className="text-ink">Armageddon</strong>{" "}
                est joué où la nulle donne la victoire aux Noirs.
              </p>
            </div>
          </details>

          <details className="tdr-sec">
            <summary>
              <span>Ligue des Challengers</span>
              <span className="tdr-sec-meta">Aller-retour mensuel</span>
            </summary>
            <div className="tdr-sec-body space-y-2.5 text-sm leading-relaxed text-ink-secondary">
              <p>
                Championnat mensuel en matchs aller-retour avec barème 3 / 1 / 0.
                Le <strong className="text-ink">1er du classement</strong> obtient
                le Duel pour le Trône face au Roi en titre (qui est qualifié
                d&apos;office et ne participe pas à la Ligue).
              </p>
              <p>
                Les liens Lichess ouvrent dès le matin du jour J pour faciliter
                l&apos;organisation, mais le forfait automatique d&apos;une minute ne
                s&apos;active qu&apos;après l&apos;heure officielle et le délai
                de grâce.
              </p>
            </div>
          </details>

          <details className="tdr-sec">
            <summary>
              <span>Duel pour le Trône &amp; Roi du Mois</span>
              <span className="tdr-sec-meta">6 parties + Armageddon</span>
            </summary>
            <div className="tdr-sec-body space-y-2.5 text-sm leading-relaxed text-ink-secondary">
              <p>
                Le vainqueur de la Ligue des Challengers défie le Roi en titre
                en 6 parties : alternance 3 Blancs et 3 Noirs, arrêt anticipé à{" "}
                <strong className="text-ink">3,5 pts</strong>.
              </p>
              <p>
                À 3 – 3, un Armageddon départage les deux joueurs avec victoire
                des Noirs sur nulle. Le palmarès et les défenses du Club
                d&apos;échecs de l&apos;EPAC sont archivés dans{" "}
                <strong className="text-ink">Le Roi du Mois</strong>.
              </p>
            </div>
          </details>

          <details className="tdr-sec">
            <summary>
              <span>Espace Club · Retour sur les parties, Blog et Tchat</span>
              <span className="tdr-sec-meta">Pass Club EPAC</span>
            </summary>
            <div className="tdr-sec-body space-y-2.5 text-sm leading-relaxed text-ink-secondary">
              <p>
                Les rubriques{" "}
                <strong className="text-ink">Retour sur les parties</strong>,{" "}
                <strong className="text-ink">Blog</strong> et{" "}
                <strong className="text-ink">Tchat</strong> sont protégées par
                le <strong className="text-ink">Pass Club EPAC</strong> partagé
                dans le groupe WhatsApp du club.
              </p>
              <p>
                Une fois déverrouillé avec votre nom et votre pseudo, vous
                pouvez rejouer les parties Lichess, Chess.com ou PGN sur le
                mini-échiquier interactif (touches{" "}
                <strong className="text-ink">← →</strong> pour les coups,{" "}
                <strong className="text-ink">↑ ↓</strong> pour début et fin,{" "}
                <strong className="text-ink">F</strong> pour retourner), publier
                des actualités et voter sur le Blog, ou échanger en direct sur le
                Tchat.
              </p>
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}
