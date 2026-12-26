"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ClubActor } from "@/lib/club-auth";
import type { LoadedSharedGame } from "@/lib/community-data";
import { ExternalLinkIcon } from "@/components/ChessIcons";
import { ClubAccessGate } from "@/components/ClubAccessGate";
import { LocalDateTime } from "@/components/LocalDateTime";
import { MiniChessBoard } from "@/components/MiniChessBoard";

export interface SerializedSharedGame
  extends Omit<LoadedSharedGame, "createdAt"> {
  createdAtIso: string;
}

const PLATFORM_LABELS: Record<string, string> = {
  lichess: "Lichess",
  chesscom: "Chess.com",
  pgn: "PGN",
};

export function SharedGamesClient({
  games,
  actor,
  hasAccessCode,
  schemaReady,
}: {
  games: SerializedSharedGame[];
  actor: ClubActor | null;
  hasAccessCode: boolean;
  schemaReady: boolean;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [gameUrl, setGameUrl] = useState("");
  const [pgn, setPgn] = useState("");
  const [eventContext, setEventContext] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  async function handlePublish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/shared-games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          gameUrl: gameUrl.trim() || null,
          pgn: pgn.trim() || null,
          eventContext: eventContext.trim() || null,
          notes: notes.trim() || null,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!res.ok) {
        setFeedback({
          kind: "err",
          text: payload.error ?? "Impossible de publier la partie.",
        });
        return;
      }

      setFeedback({
        kind: "ok",
        text: "Partie publiée avec succès sur l'espace du club.",
      });
      setTitle("");
      setGameUrl("");
      setPgn("");
      setEventContext("");
      setNotes("");
      router.refresh();
    } catch {
      setFeedback({ kind: "err", text: "Erreur réseau. Veuillez réessayer." });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(gameId: string, gameTitle: string) {
    if (!window.confirm(`Supprimer la partie partagée « ${gameTitle} » ?`)) {
      return;
    }
    setDeletingId(gameId);
    try {
      const res = await fetch(`/api/shared-games/${gameId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        router.refresh();
      }
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-8">
      <ClubAccessGate
        actor={actor}
        hasAccessCode={hasAccessCode}
        mode="inline-banner"
        contextLabel="le partage de parties"
      />

      {!schemaReady ? (
        <div className="tdr-note">
          La base de données doit être synchronisée (`npm run db:push`) pour
          activer le partage de parties.
        </div>
      ) : null}

      {actor && schemaReady ? (
        <details className="tdr-sec">
          <summary>
            <span>Partager une partie · Lichess, Chess.com ou PGN</span>
            <span className="tdr-sec-meta on">Mini-échiquier automatique</span>
          </summary>

          <div className="tdr-sec-body">
            <form onSubmit={handlePublish} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="sg-title" className="tdr-label">
                    Titre de la partie
                  </label>
                  <input
                    id="sg-title"
                    type="text"
                    required
                    minLength={3}
                    maxLength={100}
                    placeholder="Ex. Finale Poule A — Gambit Dame"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="tdr-input"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="sg-context" className="tdr-label">
                    Contexte · optionnel
                  </label>
                  <input
                    id="sg-context"
                    type="text"
                    maxLength={80}
                    placeholder="Ex. Tournoi du Roi · Ligue · Amical"
                    value={eventContext}
                    onChange={(e) => setEventContext(e.target.value)}
                    className="tdr-input"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sg-url" className="tdr-label">
                  Lien Lichess ou Chess.com · optionnel
                </label>
                <input
                  id="sg-url"
                  type="url"
                  placeholder="https://lichess.org/abcdefgh ou https://www.chess.com/game/..."
                  value={gameUrl}
                  onChange={(e) => setGameUrl(e.target.value)}
                  className="tdr-input"
                />
                <p className="text-xs text-ink-muted">
                  Pour un lien Lichess, le PGN est importé automatiquement. Pour
                  Chess.com, collez le PGN ci-dessous.
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sg-pgn" className="tdr-label">
                  PGN de la partie · optionnel si lien Lichess valide
                </label>
                <textarea
                  id="sg-pgn"
                  rows={4}
                  placeholder="[White &quot;Joueur A&quot;]&#10;[Black &quot;Joueur B&quot;]&#10;1. e4 e5 2. Nf3 Nc6 ..."
                  value={pgn}
                  onChange={(e) => setPgn(e.target.value)}
                  className="tdr-input font-mono text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sg-notes" className="tdr-label">
                  Commentaire ou moments clés · optionnel
                </label>
                <textarea
                  id="sg-notes"
                  rows={2}
                  maxLength={1000}
                  placeholder="Ex. Sacrifice de qualité au 18e coup..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="tdr-input"
                />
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

              <div className="flex flex-wrap justify-end gap-2.5">
                <button
                  type="submit"
                  disabled={submitting}
                  className="tdr-btn-primary"
                >
                  {submitting ? "Publication..." : "Publier la partie"}
                </button>
              </div>
            </form>
          </div>
        </details>
      ) : null}

      {games.length === 0 ? (
        <div className="tdr-card p-8 text-center text-sm text-ink-secondary">
          Aucune partie partagée pour le moment. Publiez la première partie du
          club !
        </div>
      ) : (
        <div className="space-y-6">
          {games.map((game) => (
            <article key={game.id} className="tdr-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-full border border-gold-border bg-gold-soft px-2.5 py-0.5 font-semibold text-gold">
                      {PLATFORM_LABELS[game.sourcePlatform] ?? "PGN"}
                    </span>
                    {game.eventContext ? (
                      <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 font-medium text-ink-secondary">
                        {game.eventContext}
                      </span>
                    ) : null}
                    <span className="text-ink-muted">
                      Publié par{" "}
                      <strong className="text-ink">{game.authorName}</strong> · @
                      {game.authorPseudo} ·{" "}
                      <LocalDateTime iso={game.createdAtIso} />
                    </span>
                  </div>

                  <h2 className="font-display text-2xl font-semibold text-ink">
                    {game.title}
                  </h2>

                  <p className="text-sm font-medium text-ink-secondary">
                    {game.whitePlayer}{" "}
                    <span className="text-ink-muted font-normal">vs</span>{" "}
                    {game.blackPlayer}{" "}
                    <span className="ml-2 rounded border border-line bg-surface px-2 py-0.5 text-xs font-semibold text-ink tabular-nums">
                      {game.result}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  {game.gameUrl ? (
                    <a
                      href={game.gameUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tdr-btn-secondary tdr-btn-sm"
                    >
                      <span>Voir la source</span>
                      <ExternalLinkIcon className="h-3.5 w-3.5" />
                    </a>
                  ) : null}
                  {actor?.isAdmin ? (
                    <button
                      type="button"
                      disabled={deletingId === game.id}
                      onClick={() => handleDelete(game.id, game.title)}
                      className="tdr-btn-danger tdr-btn-sm"
                    >
                      Supprimer
                    </button>
                  ) : null}
                </div>
              </div>

              <MiniChessBoard pgn={game.pgn} />

              {game.notes ? (
                <p className="rounded-[12px] border border-line bg-surface px-4 py-3 text-sm leading-relaxed text-ink-secondary whitespace-pre-line">
                  {game.notes}
                </p>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
