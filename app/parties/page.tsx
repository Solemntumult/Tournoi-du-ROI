import { getClubActor, loadPublicClubSettings } from "@/lib/club-auth";
import { loadSharedGames } from "@/lib/community-data";
import { ClubAccessGate } from "@/components/ClubAccessGate";
import { SharedGamesClient } from "@/components/SharedGamesClient";

export const dynamic = "force-dynamic";

export default async function SharedGamesPage() {
  const [actor, settings] = await Promise.all([
    getClubActor(),
    loadPublicClubSettings(),
  ]);

  const canRead = Boolean(actor || settings.communityPublicRead);
  const loaded = canRead
    ? await loadSharedGames(40)
    : { schemaReady: true, items: [] };

  return (
    <div className="space-y-8">
      <section className="text-center border-b border-line pb-5 animate-reveal">
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink leading-[1.22] sm:text-4xl">
          Retour sur les parties
        </h1>
      </section>

      {!canRead ? (
        <ClubAccessGate
          actor={null}
          hasAccessCode={settings.hasAccessCode}
          mode="full-gate"
          contextLabel="aux parties partagées du club"
        />
      ) : (
        <SharedGamesClient
          actor={actor}
          hasAccessCode={settings.hasAccessCode}
          schemaReady={loaded.schemaReady}
          games={loaded.items.map((g) => ({
            ...g,
            createdAtIso: g.createdAt.toISOString(),
          }))}
        />
      )}
    </div>
  );
}
