"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { ClubActor } from "@/lib/club-auth";
import {
  BLOG_CATEGORIES,
  getBlogCategoryLabel,
  type LoadedBlogPost,
} from "@/lib/community-data";
import { ClubAccessGate } from "@/components/ClubAccessGate";
import { LocalDateTime } from "@/components/LocalDateTime";

export interface SerializedBlogPost
  extends Omit<LoadedBlogPost, "createdAt" | "updatedAt"> {
  createdAtIso: string;
}

export function BlogFeedClient({
  posts: initialPosts,
  actor,
  hasAccessCode,
  schemaReady,
}: {
  posts: SerializedBlogPost[];
  actor: ClubActor | null;
  hasAccessCode: boolean;
  schemaReady: boolean;
}) {
  const router = useRouter();
  const [posts, setPosts] = useState(initialPosts);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"recent" | "top" | "discussed">("recent");

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>("actualites");
  const [content, setContent] = useState("");
  const [externalUrl, setExternalUrl] = useState("");
  const [pgn, setPgn] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visiblePosts = useMemo(() => {
    const filtered =
      categoryFilter === "all"
        ? posts
        : posts.filter((p) => p.category === categoryFilter);

    return [...filtered].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sortBy === "top" && b.voteScore !== a.voteScore) {
        return b.voteScore - a.voteScore;
      }
      if (sortBy === "discussed" && b.commentCount !== a.commentCount) {
        return b.commentCount - a.commentCount;
      }
      return Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso);
    });
  }, [posts, categoryFilter, sortBy]);

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/blog/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          category,
          content,
          externalUrl: externalUrl.trim() || null,
          pgn: pgn.trim() || null,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        post?: {
          id: string;
          title: string;
          category: string;
          content: string;
          externalUrl: string | null;
          pgn: string | null;
          authorName: string;
          authorPseudo: string;
          isAdminAuthor: boolean;
          pinned: boolean;
          voteScore: number;
          commentCount: number;
          createdAt: string;
        };
      };

      if (!res.ok || !payload.post) {
        setError(payload.error ?? "Impossible de publier l'article.");
        return;
      }

      const created = payload.post;
      setPosts((prev) => [
        {
          id: created.id,
          title: created.title,
          category: created.category,
          content: created.content,
          externalUrl: created.externalUrl,
          pgn: created.pgn,
          authorName: created.authorName,
          authorPseudo: created.authorPseudo,
          isAdminAuthor: created.isAdminAuthor,
          pinned: created.pinned,
          voteScore: created.voteScore,
          commentCount: created.commentCount,
          myVote: 1,
          createdAtIso: created.createdAt ?? new Date().toISOString(),
        },
        ...prev,
      ]);
      setTitle("");
      setContent("");
      setExternalUrl("");
      setPgn("");
      router.refresh();
    } catch {
      setError("Erreur réseau. Réessayez.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVote(postId: string, value: 1 | -1) {
    if (!actor) return;
    const res = await fetch(`/api/blog/posts/${postId}/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      voteScore?: number;
      myVote?: 1 | -1 | 0;
    };
    if (!res.ok || typeof payload.voteScore !== "number") return;

    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              voteScore: payload.voteScore!,
              myVote: payload.myVote ?? 0,
            }
          : p
      )
    );
  }

  async function handleTogglePin(postId: string, nextPinned: boolean) {
    const res = await fetch(`/api/blog/posts/${postId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pinned: nextPinned }),
    });
    if (res.ok) {
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, pinned: nextPinned } : p))
      );
      router.refresh();
    }
  }

  async function handleDelete(postId: string, postTitle: string) {
    if (!window.confirm(`Supprimer l'article « ${postTitle} » ?`)) return;
    const res = await fetch(`/api/blog/posts/${postId}`, { method: "DELETE" });
    if (res.ok) {
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <ClubAccessGate
        actor={actor}
        hasAccessCode={hasAccessCode}
        mode="inline-banner"
        contextLabel="le blog du club"
      />

      {!schemaReady ? (
        <div className="tdr-note">
          La base de données doit être synchronisée (`npm run db:push`) pour
          activer le blog du club.
        </div>
      ) : null}

      {actor && schemaReady ? (
        <details className="tdr-sec">
          <summary>
            <span>Publier une actualité ou discussion</span>
            <span className="tdr-sec-meta on">Ouvert aux membres EPAC</span>
          </summary>

          <div className="tdr-sec-body">
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor="blog-title" className="tdr-label">
                    Titre du sujet
                  </label>
                  <input
                    id="blog-title"
                    type="text"
                    required
                    minLength={4}
                    maxLength={140}
                    placeholder="Ex. Analyse : comment défendre contre la Sicilienne ?"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="tdr-input"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="blog-cat" className="tdr-label">
                    Catégorie
                  </label>
                  <select
                    id="blog-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="tdr-input"
                  >
                    {BLOG_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="blog-content" className="tdr-label">
                  Contenu
                </label>
                <textarea
                  id="blog-content"
                  rows={5}
                  required
                  minLength={6}
                  maxLength={8000}
                  placeholder="Partagez vos actualités échiquéennes, analyses de variantes ou retours sur les tournois du club..."
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="tdr-input"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="blog-url" className="tdr-label">
                    Lien Lichess ou article · optionnel
                  </label>
                  <input
                    id="blog-url"
                    type="url"
                    placeholder="https://..."
                    value={externalUrl}
                    onChange={(e) => setExternalUrl(e.target.value)}
                    className="tdr-input"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="blog-pgn" className="tdr-label">
                    PGN pour mini-échiquier · optionnel
                  </label>
                  <input
                    id="blog-pgn"
                    type="text"
                    placeholder="1. e4 c5 2. Nf3 d6..."
                    value={pgn}
                    onChange={(e) => setPgn(e.target.value)}
                    className="tdr-input font-mono text-xs"
                  />
                </div>
              </div>

              {error ? <p className="tdr-note tdr-note-ko">{error}</p> : null}

              <div className="flex flex-wrap justify-end gap-2.5">
                <button
                  type="submit"
                  disabled={submitting}
                  className="tdr-btn-primary"
                >
                  {submitting ? "Publication..." : "Publier sur le blog"}
                </button>
              </div>
            </form>
          </div>
        </details>
      ) : null}

      {/* Barre filtres catégories + tri façon Reddit épuré */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
              categoryFilter === "all"
                ? "border-gold-border bg-gold-soft text-gold"
                : "border-line bg-card text-ink-secondary hover:text-ink"
            }`}
          >
            Tout
          </button>
          {BLOG_CATEGORIES.map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => setCategoryFilter(c.value)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                categoryFilter === c.value
                  ? "border-gold-border bg-gold-soft text-gold"
                  : "border-line bg-card text-ink-secondary hover:text-ink"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="inline-flex w-fit rounded-[10px] border border-line-strong bg-surface p-1 text-xs">
          {(
            [
              { id: "recent", label: "Récents" },
              { id: "top", label: "Populaires" },
              { id: "discussed", label: "Commentés" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSortBy(item.id)}
              className={`rounded-[7px] px-3 py-1 font-semibold transition-colors ${
                sortBy === item.id
                  ? "bg-card text-gold border border-gold-border/60"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Liste des publications */}
      {visiblePosts.length === 0 ? (
        <div className="tdr-card p-8 text-center text-sm text-ink-secondary">
          Aucune publication dans cette catégorie pour le moment.
        </div>
      ) : (
        <div className="space-y-4">
          {visiblePosts.map((post) => {
            const excerpt =
              post.content.length > 260
                ? `${post.content.slice(0, 260).trim()}…`
                : post.content;

            return (
              <article
                key={post.id}
                className="tdr-card flex overflow-hidden transition-colors hover:border-gold-border"
              >
                {/* Colonne de vote latérale */}
                <div className="flex w-14 shrink-0 flex-col items-center justify-start gap-1 border-r border-line bg-surface/75 py-4">
                  <button
                    type="button"
                    disabled={!actor}
                    onClick={() => handleVote(post.id, 1)}
                    aria-label="Voter pour"
                    title={
                      actor
                        ? "Voter pour"
                        : "Connectez-vous avec le Pass Club pour voter"
                    }
                    className={`flex h-7 w-7 items-center justify-center rounded-[8px] text-xs font-bold transition-colors ${
                      post.myVote === 1
                        ? "bg-gold text-white"
                        : "text-ink-secondary hover:bg-card hover:text-gold"
                    }`}
                  >
                    ▲
                  </button>
                  <span className="text-sm font-bold tabular-nums text-ink">
                    {post.voteScore}
                  </span>
                  <button
                    type="button"
                    disabled={!actor}
                    onClick={() => handleVote(post.id, -1)}
                    aria-label="Voter contre"
                    title={
                      actor
                        ? "Voter contre"
                        : "Connectez-vous avec le Pass Club pour voter"
                    }
                    className={`flex h-7 w-7 items-center justify-center rounded-[8px] text-xs font-bold transition-colors ${
                      post.myVote === -1
                        ? "bg-loss text-white"
                        : "text-ink-secondary hover:bg-card hover:text-loss"
                    }`}
                  >
                    ▼
                  </button>
                </div>

                {/* Contenu principal */}
                <div className="flex-1 p-5 space-y-3 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {post.pinned ? (
                      <span className="rounded-full border border-win-border bg-win-soft px-2.5 py-0.5 font-semibold text-win">
                        Épinglé
                      </span>
                    ) : null}
                    <span className="rounded-full border border-gold-border bg-gold-soft px-2.5 py-0.5 font-semibold text-gold">
                      {getBlogCategoryLabel(post.category)}
                    </span>
                    {post.pgn ? (
                      <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 font-medium text-ink-secondary">
                        Échiquier joint
                      </span>
                    ) : null}
                    <span className="text-ink-muted">
                      Par <strong className="text-ink">{post.authorName}</strong>{" "}
                      · @{post.authorPseudo}
                      {post.isAdminAuthor ? (
                        <span className="ml-1.5 rounded border border-gold-border bg-gold-soft px-1.5 py-0.5 text-[10px] font-semibold text-gold">
                          Admin
                        </span>
                      ) : null}{" "}
                      · <LocalDateTime iso={post.createdAtIso} />
                    </span>
                  </div>

                  <Link
                    href={`/blog/${post.id}`}
                    className="block font-display text-xl font-semibold text-ink hover:text-gold transition-colors sm:text-2xl"
                  >
                    {post.title}
                  </Link>

                  <p className="text-sm leading-relaxed text-ink-secondary whitespace-pre-line">
                    {excerpt}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                    <Link
                      href={`/blog/${post.id}`}
                      className="text-xs font-semibold text-gold hover:underline"
                    >
                      {post.commentCount}{" "}
                      {post.commentCount > 1 ? "commentaires" : "commentaire"} ·
                      Lire &amp; discuter →
                    </Link>

                    {actor?.isAdmin ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleTogglePin(post.id, !post.pinned)}
                          className="tdr-btn-secondary tdr-btn-sm"
                        >
                          {post.pinned ? "Désépingler" : "Épingler"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(post.id, post.title)}
                          className="tdr-btn-danger tdr-btn-sm"
                        >
                          Supprimer
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
