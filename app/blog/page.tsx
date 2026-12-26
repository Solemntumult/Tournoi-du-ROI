import { getClubActor, loadPublicClubSettings } from "@/lib/club-auth";
import { loadBlogFeed } from "@/lib/community-data";
import { ClubAccessGate } from "@/components/ClubAccessGate";
import { BlogFeedClient } from "@/components/BlogFeedClient";

export const dynamic = "force-dynamic";

export default async function BlogPage() {
  const [actor, settings] = await Promise.all([
    getClubActor(),
    loadPublicClubSettings(),
  ]);

  const canRead = Boolean(actor || settings.communityPublicRead);
  const loaded = canRead
    ? await loadBlogFeed(actor?.voterKey ?? null)
    : { schemaReady: true, posts: [] };

  return (
    <div className="space-y-8">
      <section className="text-center border-b border-line pb-5 animate-reveal">
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink leading-[1.22] sm:text-4xl">
          Blog
        </h1>
      </section>

      {!canRead ? (
        <ClubAccessGate
          actor={null}
          hasAccessCode={settings.hasAccessCode}
          mode="full-gate"
          contextLabel="au blog du club"
        />
      ) : (
        <BlogFeedClient
          actor={actor}
          hasAccessCode={settings.hasAccessCode}
          schemaReady={loaded.schemaReady}
          posts={loaded.posts.map((p) => ({
            ...p,
            createdAtIso: p.createdAt.toISOString(),
          }))}
        />
      )}
    </div>
  );
}
