"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { ClubActor } from "@/lib/club-auth";
import {
  getBlogCategoryLabel,
  type LoadedBlogComment,
  type LoadedBlogPost,
} from "@/lib/community-data";
import { ExternalLinkIcon } from "@/components/ChessIcons";
import { ClubAccessGate } from "@/components/ClubAccessGate";
import { LocalDateTime } from "@/components/LocalDateTime";
import { MiniChessBoard } from "@/components/MiniChessBoard";

export interface SerializedBlogDetail
  extends Omit<LoadedBlogPost, "createdAt" | "updatedAt"> {
  createdAtIso: string;
}

export interface SerializedBlogComment
  extends Omit<LoadedBlogComment, "createdAt"> {
  createdAtIso: string;
}

function CommentNode({
  comment,
  childrenMap,
  depth,
  actor,
  replyingTo,
  setReplyingTo,
  replyText,
  setReplyText,
  onSubmitReply,
  onDeleteComment,
  submitting,
}: {
  comment: SerializedBlogComment;
  childrenMap: Map<string, SerializedBlogComment[]>;
  depth: number;
  actor: ClubActor | null;
  replyingTo: string | null;
  setReplyingTo: (id: string | null) => void;
  replyText: string;
  setReplyText: (val: string) => void;
  onSubmitReply: (parentId: string) => void;
  onDeleteComment: (commentId: string) => void;
  submitting: boolean;
}) {
  const replies = childrenMap.get(comment.id) ?? [];

  return (
    <div
      className={
        depth > 0
          ? "mt-3 border-l-2 border-gold-border/60 pl-4 space-y-2.5"
          : "border-b border-line pb-4 last:border-b-0 space-y-2.5"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-ink-muted">
          <strong className="text-ink">{comment.authorName}</strong> · @
          {comment.authorPseudo}
          {comment.isAdminAuthor ? (
            <span className="ml-1.5 rounded border border-gold-border bg-gold-soft px-1.5 py-0.5 text-[10px] font-semibold text-gold">
              Admin
            </span>
          ) : null}{" "}
          · <LocalDateTime iso={comment.createdAtIso} />
        </span>

        <div className="flex items-center gap-2">
          {actor && depth < 3 ? (
            <button
              type="button"
              onClick={() =>
                setReplyingTo(replyingTo === comment.id ? null : comment.id)
              }
              className="text-xs font-semibold text-gold hover:underline"
            >
              {replyingTo === comment.id ? "Annuler" : "Répondre"}
            </button>
          ) : null}
          {actor?.isAdmin ? (
            <button
              type="button"
              onClick={() => onDeleteComment(comment.id)}
              className="text-xs font-semibold text-loss hover:underline"
            >
              Supprimer
            </button>
          ) : null}
        </div>
      </div>

      <p className="text-sm leading-relaxed text-ink whitespace-pre-line">
        {comment.content}
      </p>

      {replyingTo === comment.id ? (
        <div className="rounded-[12px] border-2 border-line-strong bg-surface p-3 space-y-2.5">
          <textarea
            rows={2}
            placeholder={`Répondre à ${comment.authorName}...`}
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            className="tdr-input"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={submitting || replyText.trim().length < 2}
              onClick={() => onSubmitReply(comment.id)}
              className="tdr-btn-primary tdr-btn-sm"
            >
              {submitting ? "Envoi..." : "Publier la réponse"}
            </button>
          </div>
        </div>
      ) : null}

      {replies.map((child) => (
        <CommentNode
          key={child.id}
          comment={child}
          childrenMap={childrenMap}
          depth={depth + 1}
          actor={actor}
          replyingTo={replyingTo}
          setReplyingTo={setReplyingTo}
          replyText={replyText}
          setReplyText={setReplyText}
          onSubmitReply={onSubmitReply}
          onDeleteComment={onDeleteComment}
          submitting={submitting}
        />
      ))}
    </div>
  );
}

export function BlogPostDetailClient({
  post: initialPost,
  comments: initialComments,
  actor,
  hasAccessCode,
}: {
  post: SerializedBlogDetail;
  comments: SerializedBlogComment[];
  actor: ClubActor | null;
  hasAccessCode: boolean;
}) {
  const router = useRouter();
  const [post, setPost] = useState(initialPost);
  const [comments, setComments] = useState(initialComments);
  const [commentBody, setCommentBody] = useState("");
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { rootComments, childrenMap } = useMemo(() => {
    const roots: SerializedBlogComment[] = [];
    const byParent = new Map<string, SerializedBlogComment[]>();
    for (const c of comments) {
      if (!c.parentId) {
        roots.push(c);
      } else {
        const list = byParent.get(c.parentId) ?? [];
        list.push(c);
        byParent.set(c.parentId, list);
      }
    }
    return { rootComments: roots, childrenMap: byParent };
  }, [comments]);

  async function handleVote(value: 1 | -1) {
    if (!actor) return;
    const res = await fetch(`/api/blog/posts/${post.id}/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      voteScore?: number;
      myVote?: 1 | -1 | 0;
    };
    if (!res.ok || typeof payload.voteScore !== "number") return;
    setPost((prev) => ({
      ...prev,
      voteScore: payload.voteScore!,
      myVote: payload.myVote ?? 0,
    }));
  }

  async function postComment(content: string, parentId: string | null) {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/blog/posts/${post.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, parentId }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        comment?: {
          id: string;
          postId: string;
          parentId: string | null;
          authorName: string;
          authorPseudo: string;
          isAdminAuthor: boolean;
          content: string;
          createdAt: string;
        };
      };
      if (!res.ok || !payload.comment) {
        setError(payload.error ?? "Impossible d'envoyer le commentaire.");
        return;
      }
      const created = payload.comment;
      setComments((prev) => [
        ...prev,
        {
          id: created.id,
          postId: created.postId,
          parentId: created.parentId,
          authorName: created.authorName,
          authorPseudo: created.authorPseudo,
          isAdminAuthor: created.isAdminAuthor,
          content: created.content,
          createdAtIso: created.createdAt ?? new Date().toISOString(),
        },
      ]);
      if (parentId) {
        setReplyingTo(null);
        setReplyText("");
      } else {
        setCommentBody("");
      }
      router.refresh();
    } catch {
      setError("Erreur réseau.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteComment(commentId: string) {
    if (!window.confirm("Supprimer ce commentaire ?")) return;
    const res = await fetch(`/api/blog/comments/${commentId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <ClubAccessGate
        actor={actor}
        hasAccessCode={hasAccessCode}
        mode="inline-banner"
        contextLabel="cet article"
      />

      <article className="tdr-card flex overflow-hidden">
        <div className="flex w-14 shrink-0 flex-col items-center justify-start gap-1 border-r border-line bg-surface/75 py-5">
          <button
            type="button"
            disabled={!actor}
            onClick={() => handleVote(1)}
            aria-label="Voter pour"
            className={`flex h-8 w-8 items-center justify-center rounded-[8px] text-sm font-bold transition-colors ${
              post.myVote === 1
                ? "bg-gold text-white"
                : "text-ink-secondary hover:bg-card hover:text-gold"
            }`}
          >
            ▲
          </button>
          <span className="text-base font-bold tabular-nums text-ink">
            {post.voteScore}
          </span>
          <button
            type="button"
            disabled={!actor}
            onClick={() => handleVote(-1)}
            aria-label="Voter contre"
            className={`flex h-8 w-8 items-center justify-center rounded-[8px] text-sm font-bold transition-colors ${
              post.myVote === -1
                ? "bg-loss text-white"
                : "text-ink-secondary hover:bg-card hover:text-loss"
            }`}
          >
            ▼
          </button>
        </div>

        <div className="flex-1 p-5 sm:p-7 space-y-5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-gold-border bg-gold-soft px-2.5 py-0.5 font-semibold text-gold">
              {getBlogCategoryLabel(post.category)}
            </span>
            <span className="text-ink-muted">
              Publié par <strong className="text-ink">{post.authorName}</strong>{" "}
              · @{post.authorPseudo}
              {post.isAdminAuthor ? (
                <span className="ml-1.5 rounded border border-gold-border bg-gold-soft px-1.5 py-0.5 text-[10px] font-semibold text-gold">
                  Admin
                </span>
              ) : null}{" "}
              · <LocalDateTime iso={post.createdAtIso} />
            </span>
          </div>

          <h1 className="font-display text-3xl font-semibold text-ink leading-[1.18] sm:text-4xl">
            {post.title}
          </h1>

          <div className="text-sm leading-[1.7] text-ink whitespace-pre-line">
            {post.content}
          </div>

          {post.externalUrl ? (
            <div>
              <a
                href={post.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="tdr-btn-secondary tdr-btn-sm"
              >
                <span>Ouvrir le lien partagé</span>
                <ExternalLinkIcon className="h-3.5 w-3.5" />
              </a>
            </div>
          ) : null}

          {post.pgn ? (
            <div className="border-t border-line pt-4">
              <MiniChessBoard pgn={post.pgn} />
            </div>
          ) : null}
        </div>
      </article>

      {/* Commentaires encadrés proprement */}
      <section className="rounded-[14px] border-2 border-line-strong bg-card p-5 sm:p-6 space-y-5 shadow-sm">
        <h2 className="font-display text-2xl font-semibold text-ink">
          Discussions · {comments.length}
        </h2>

        {actor ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void postComment(commentBody, null);
            }}
            className="space-y-3"
          >
            <textarea
              rows={3}
              required
              minLength={2}
              maxLength={2500}
              placeholder="Ajouter votre avis ou analyse..."
              value={commentBody}
              onChange={(e) => setCommentBody(e.target.value)}
              className="tdr-input"
            />
            {error ? <p className="tdr-note tdr-note-ko">{error}</p> : null}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="tdr-btn-primary"
              >
                {submitting ? "Envoi..." : "Commenter"}
              </button>
            </div>
          </form>
        ) : null}

        {rootComments.length === 0 ? (
          <p className="text-sm text-ink-secondary">
            Aucun commentaire pour le moment.
          </p>
        ) : (
          <div className="space-y-4 pt-2">
            {rootComments.map((comment) => (
              <CommentNode
                key={comment.id}
                comment={comment}
                childrenMap={childrenMap}
                depth={0}
                actor={actor}
                replyingTo={replyingTo}
                setReplyingTo={setReplyingTo}
                replyText={replyText}
                setReplyText={setReplyText}
                onSubmitReply={(parentId) => void postComment(replyText, parentId)}
                onDeleteComment={(id) => void handleDeleteComment(id)}
                submitting={submitting}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
