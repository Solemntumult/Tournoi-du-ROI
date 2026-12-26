import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getClubActor, loadPublicClubSettings } from "@/lib/club-auth";
import { loadBlogPostDetail } from "@/lib/community-data";
import { ClubAccessGate } from "@/components/ClubAccessGate";
import { BlogPostDetailClient } from "@/components/BlogPostDetailClient";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export default async function BlogPostDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    notFound();
  }

  const [actor, settings] = await Promise.all([
    getClubActor(),
    loadPublicClubSettings(),
  ]);

  const canRead = Boolean(actor || settings.communityPublicRead);

  if (!canRead) {
    return (
      <div className="space-y-6">
        <Link
          href="/blog"
          className="text-xs font-medium text-ink-secondary hover:text-gold transition-colors"
        >
          ← Retour au blog
        </Link>
        <ClubAccessGate
          actor={null}
          hasAccessCode={settings.hasAccessCode}
          mode="full-gate"
          contextLabel="à cet article du club"
        />
      </div>
    );
  }

  const detail = await loadBlogPostDetail(id, actor?.voterKey ?? null);
  if (!detail.schemaReady || !detail.post) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <Link
        href="/blog"
        className="inline-block text-xs font-medium text-ink-secondary hover:text-gold transition-colors"
      >
        ← Retour au blog
      </Link>

      <BlogPostDetailClient
        actor={actor}
        hasAccessCode={settings.hasAccessCode}
        post={{
          ...detail.post,
          createdAtIso: detail.post.createdAt.toISOString(),
        }}
        comments={detail.comments.map((c) => ({
          ...c,
          createdAtIso: c.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
