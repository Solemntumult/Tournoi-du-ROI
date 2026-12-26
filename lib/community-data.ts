import { asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import {
  blogComments,
  blogPosts,
  blogVotes,
  chatMessages,
  sharedGames,
} from "@/db/schema";

export const BLOG_CATEGORIES = [
  { value: "actualites", label: "Actualités" },
  { value: "tournois", label: "Tournois" },
  { value: "analyse", label: "Analyse" },
  { value: "club", label: "Vie du club" },
  { value: "autre", label: "Discussion" },
] as const;

export type BlogCategory = (typeof BLOG_CATEGORIES)[number]["value"];

export function getBlogCategoryLabel(category: string): string {
  return (
    BLOG_CATEGORIES.find((c) => c.value === category)?.label ?? "Discussion"
  );
}

export interface LoadedSharedGame {
  id: string;
  title: string;
  sourcePlatform: string;
  gameUrl: string | null;
  pgn: string;
  whitePlayer: string;
  blackPlayer: string;
  result: string;
  eventContext: string | null;
  notes: string | null;
  authorName: string;
  authorPseudo: string;
  isAdminAuthor: boolean;
  createdAt: Date;
}

export interface LoadedBlogPost {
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
  myVote: 1 | -1 | 0;
  createdAt: Date;
  updatedAt: Date;
}

export interface LoadedBlogComment {
  id: string;
  postId: string;
  parentId: string | null;
  authorName: string;
  authorPseudo: string;
  isAdminAuthor: boolean;
  content: string;
  createdAt: Date;
}

export interface LoadedChatMessage {
  id: string;
  authorName: string;
  authorPseudo: string;
  isAdminAuthor: boolean;
  body: string;
  createdAt: Date;
}

export async function loadSharedGames(limit = 40): Promise<{
  schemaReady: boolean;
  items: LoadedSharedGame[];
}> {
  const db = getDb();
  if (!db) return { schemaReady: false, items: [] };

  try {
    const rows = await db
      .select()
      .from(sharedGames)
      .orderBy(desc(sharedGames.createdAt))
      .limit(limit);
    return { schemaReady: true, items: rows };
  } catch {
    return { schemaReady: false, items: [] };
  }
}

export async function loadBlogFeed(
  voterKey: string | null,
  options?: { category?: string; sort?: "recent" | "top" | "discussed" }
): Promise<{ schemaReady: boolean; posts: LoadedBlogPost[] }> {
  const db = getDb();
  if (!db) return { schemaReady: false, posts: [] };

  try {
    const allRows = await db
      .select()
      .from(blogPosts)
      .orderBy(desc(blogPosts.pinned), desc(blogPosts.createdAt))
      .limit(80);

    const filtered =
      options?.category && options.category !== "all"
        ? allRows.filter((p) => p.category === options.category)
        : allRows;

    const sorted = [...filtered].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (options?.sort === "top") {
        if (b.voteScore !== a.voteScore) return b.voteScore - a.voteScore;
      } else if (options?.sort === "discussed") {
        if (b.commentCount !== a.commentCount) {
          return b.commentCount - a.commentCount;
        }
      }
      return b.createdAt.getTime() - a.createdAt.getTime();
    });

    const myVoteMap = new Map<string, 1 | -1>();
    if (voterKey && sorted.length > 0) {
      const votes = await db
        .select({
          postId: blogVotes.postId,
          value: blogVotes.value,
        })
        .from(blogVotes)
        .where(eq(blogVotes.voterKey, voterKey));

      const allowedIds = new Set(sorted.map((p) => p.id));
      for (const v of votes) {
        if (allowedIds.has(v.postId) && (v.value === 1 || v.value === -1)) {
          myVoteMap.set(v.postId, v.value);
        }
      }
    }

    return {
      schemaReady: true,
      posts: sorted.map((p) => ({
        ...p,
        myVote: myVoteMap.get(p.id) ?? 0,
      })),
    };
  } catch {
    return { schemaReady: false, posts: [] };
  }
}

export async function loadBlogPostDetail(
  postId: string,
  voterKey: string | null
): Promise<{
  schemaReady: boolean;
  post: LoadedBlogPost | null;
  comments: LoadedBlogComment[];
}> {
  const db = getDb();
  if (!db) return { schemaReady: false, post: null, comments: [] };

  try {
    const [post] = await db
      .select()
      .from(blogPosts)
      .where(eq(blogPosts.id, postId))
      .limit(1);

    if (!post) {
      return { schemaReady: true, post: null, comments: [] };
    }

    const [commentRows, myVotes] = await Promise.all([
      db
        .select()
        .from(blogComments)
        .where(eq(blogComments.postId, postId))
        .orderBy(asc(blogComments.createdAt)),
      voterKey
        ? db
            .select({ value: blogVotes.value })
            .from(blogVotes)
            .where(inArray(blogVotes.postId, [postId]))
        : Promise.resolve([]),
    ]);

    let myVote: 1 | -1 | 0 = 0;
    if (voterKey) {
      const [v] = await db
        .select({ value: blogVotes.value })
        .from(blogVotes)
        .where(eq(blogVotes.postId, postId));
      // Filtré proprement ci-dessous si plusieurs votes existent : requête ciblée
      void myVotes;
      void v;
      const allPostVotes = await db
        .select({ voterKey: blogVotes.voterKey, value: blogVotes.value })
        .from(blogVotes)
        .where(eq(blogVotes.postId, postId));
      const mine = allPostVotes.find((item) => item.voterKey === voterKey);
      if (mine && (mine.value === 1 || mine.value === -1)) {
        myVote = mine.value;
      }
    }

    return {
      schemaReady: true,
      post: {
        ...post,
        myVote,
      },
      comments: commentRows,
    };
  } catch {
    return { schemaReady: false, post: null, comments: [] };
  }
}

export async function loadRecentChatMessages(limit = 80): Promise<{
  schemaReady: boolean;
  messages: LoadedChatMessage[];
}> {
  const db = getDb();
  if (!db) return { schemaReady: false, messages: [] };

  try {
    const rows = await db
      .select()
      .from(chatMessages)
      .orderBy(desc(chatMessages.createdAt))
      .limit(limit);
    return {
      schemaReady: true,
      messages: [...rows].reverse(),
    };
  } catch {
    return { schemaReady: false, messages: [] };
  }
}
