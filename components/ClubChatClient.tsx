"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ClubActor } from "@/lib/club-auth";
import type { LoadedChatMessage } from "@/lib/community-data";
import { ClubAccessGate } from "@/components/ClubAccessGate";
import { LocalDateTime } from "@/components/LocalDateTime";

export interface SerializedChatMessage
  extends Omit<LoadedChatMessage, "createdAt"> {
  createdAtIso: string;
}

export function ClubChatClient({
  initialMessages,
  actor,
  hasAccessCode,
  schemaReady,
}: {
  initialMessages: SerializedChatMessage[];
  actor: ClubActor | null;
  hasAccessCode: boolean;
  schemaReady: boolean;
}) {
  const [messages, setMessages] = useState<SerializedChatMessage[]>(initialMessages);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const scrollToBottom = useCallback(() => {
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages.length, scrollToBottom]);

  const fetchLatest = useCallback(async () => {
    if (!schemaReady) return;
    try {
      const res = await fetch("/api/chat", { cache: "no-store" });
      if (!res.ok) return;
      const payload = (await res.json()) as {
        messages?: Array<{
          id: string;
          authorName: string;
          authorPseudo: string;
          isAdminAuthor: boolean;
          body: string;
          createdAt: string;
        }>;
      };
      if (payload.messages) {
        setMessages(
          payload.messages.map((m) => ({
            id: m.id,
            authorName: m.authorName,
            authorPseudo: m.authorPseudo,
            isAdminAuthor: m.isAdminAuthor,
            body: m.body,
            createdAtIso: m.createdAt,
          }))
        );
      }
    } catch {
      // Ignorer erreur réseau ponctuelle lors du polling
    }
  }, [schemaReady]);

  useEffect(() => {
    if (!schemaReady) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchLatest();
      }
    }, 5500);
    return () => window.clearInterval(id);
  }, [schemaReady, fetchLatest]);

  async function handleSend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = body.trim();
    if (!trimmed) return;
    setError(null);
    setSending(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: trimmed }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: {
          id: string;
          authorName: string;
          authorPseudo: string;
          isAdminAuthor: boolean;
          body: string;
          createdAt: string;
        };
      };
      if (!res.ok || !payload.message) {
        setError(payload.error ?? "Impossible d'envoyer le message.");
        return;
      }

      const created = payload.message;
      setMessages((prev) => [
        ...prev,
        {
          id: created.id,
          authorName: created.authorName,
          authorPseudo: created.authorPseudo,
          isAdminAuthor: created.isAdminAuthor,
          body: created.body,
          createdAtIso: created.createdAt,
        },
      ]);
      setBody("");
    } catch {
      setError("Erreur réseau. Réessayez.");
    } finally {
      setSending(false);
    }
  }

  async function handleDelete(messageId: string) {
    const res = await fetch(`/api/chat/${messageId}`, { method: "DELETE" });
    if (res.ok) {
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    }
  }

  return (
    <div className="space-y-5">
      <ClubAccessGate
        actor={actor}
        hasAccessCode={hasAccessCode}
        mode="inline-banner"
        contextLabel="le tchat du club"
      />

      {!schemaReady ? (
        <div className="tdr-note">
          La base de données doit être synchronisée (`npm run db:push`) pour
          activer le tchat du club.
        </div>
      ) : null}

      <section className="rounded-[14px] border-2 border-line-strong bg-card shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-strong bg-surface px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-win" aria-hidden="true" />
            <span className="font-display text-lg font-semibold text-ink">
              Salon Club EPAC
            </span>
            <span className="text-xs text-ink-muted">
              · Actualisation auto 5 s
            </span>
          </div>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => {
              setRefreshing(true);
              void fetchLatest().finally(() => setRefreshing(false));
            }}
            className="tdr-btn-secondary tdr-btn-sm"
          >
            {refreshing ? "Synchro..." : "Actualiser"}
          </button>
        </div>

        <div
          ref={listRef}
          className="tdr-scroll-panel h-[440px] overflow-y-auto space-y-3 bg-page/60"
        >
          {messages.length === 0 ? (
            <p className="py-12 text-center text-sm text-ink-secondary">
              Aucun message dans le salon pour l&apos;instant. Lancez la
              discussion !
            </p>
          ) : (
            messages.map((msg) => {
              const isMine =
                actor &&
                msg.authorPseudo.toLowerCase() === actor.pseudo.toLowerCase();
              return (
                <div
                  key={msg.id}
                  className={`rounded-[12px] border-2 px-4 py-3 text-sm space-y-1 ${
                    isMine
                      ? "border-gold-border bg-gold-soft/45"
                      : "border-line bg-card"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-ink-muted">
                      <strong className="text-ink">{msg.authorName}</strong> · @
                      {msg.authorPseudo}
                      {msg.isAdminAuthor ? (
                        <span className="ml-1.5 rounded border border-gold-border bg-gold-soft px-1.5 py-0.5 text-[10px] font-semibold text-gold">
                          Admin
                        </span>
                      ) : null}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-ink-muted tabular-nums">
                        <LocalDateTime iso={msg.createdAtIso} />
                      </span>
                      {actor?.isAdmin ? (
                        <button
                          type="button"
                          onClick={() => void handleDelete(msg.id)}
                          className="text-[11px] font-semibold text-loss hover:underline"
                        >
                          Supprimer
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <p className="leading-relaxed text-ink whitespace-pre-wrap break-words">
                    {msg.body}
                  </p>
                </div>
              );
            })
          )}
        </div>

        {actor && schemaReady ? (
          <form
            onSubmit={handleSend}
            className="border-t border-line-strong bg-card p-4 space-y-3"
          >
            <textarea
              rows={2}
              required
              maxLength={600}
              placeholder="Écrire un message aux membres du club · Entrée pour envoyer"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  const form = e.currentTarget.form;
                  form?.requestSubmit();
                }
              }}
              className="tdr-input"
            />
            {error ? <p className="tdr-note tdr-note-ko text-xs">{error}</p> : null}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={sending || !body.trim()}
                className="tdr-btn-primary"
              >
                {sending ? "Envoi..." : "Envoyer"}
              </button>
            </div>
          </form>
        ) : null}
      </section>
    </div>
  );
}
