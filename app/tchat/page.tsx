import { getClubActor, loadPublicClubSettings } from "@/lib/club-auth";
import { loadRecentChatMessages } from "@/lib/community-data";
import { ClubAccessGate } from "@/components/ClubAccessGate";
import { ClubChatClient } from "@/components/ClubChatClient";

export const dynamic = "force-dynamic";

export default async function ClubChatPage() {
  const [actor, settings] = await Promise.all([
    getClubActor(),
    loadPublicClubSettings(),
  ]);

  const canRead = Boolean(actor || settings.communityPublicRead);
  const loaded = canRead
    ? await loadRecentChatMessages(80)
    : { schemaReady: true, messages: [] };

  return (
    <div className="space-y-8">
      <section className="text-center border-b border-line pb-5 animate-reveal">
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink leading-[1.22] sm:text-4xl">
          Tchat
        </h1>
      </section>

      {!canRead ? (
        <ClubAccessGate
          actor={null}
          hasAccessCode={settings.hasAccessCode}
          mode="full-gate"
          contextLabel="au tchat interactif"
        />
      ) : (
        <ClubChatClient
          actor={actor}
          hasAccessCode={settings.hasAccessCode}
          schemaReady={loaded.schemaReady}
          initialMessages={loaded.messages.map((m) => ({
            ...m,
            createdAtIso: m.createdAt.toISOString(),
          }))}
        />
      )}
    </div>
  );
}
