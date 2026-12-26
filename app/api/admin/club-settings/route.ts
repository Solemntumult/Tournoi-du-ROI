import { NextResponse } from "next/server";
import { z } from "zod";
import { requireDb } from "@/db";
import { auditLogs, clubSettings } from "@/db/schema";
import { isAdminAuthenticated } from "@/lib/auth";
import {
  loadAdminClubSettings,
  normalizeSafeExternalUrl,
} from "@/lib/club-auth";

const updateSchema = z.object({
  clubAccessCode: z.string().trim().max(80).optional().nullable(),
  communityPublicRead: z.boolean(),
  whatsappGroupUrl: z.string().trim().max(400).optional().nullable(),
  whatsappChannelUrl: z.string().trim().max(400).optional().nullable(),
});

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }
  const settings = await loadAdminClubSettings();
  return NextResponse.json({ settings });
}

export async function POST(request: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Paramètres invalides." },
      { status: 400 }
    );
  }

  const groupUrl = normalizeSafeExternalUrl(parsed.data.whatsappGroupUrl);
  if (parsed.data.whatsappGroupUrl?.trim() && !groupUrl) {
    return NextResponse.json(
      { error: "Le lien du groupe WhatsApp doit commencer par https:// ou http://." },
      { status: 400 }
    );
  }

  const channelUrl = normalizeSafeExternalUrl(parsed.data.whatsappChannelUrl);
  if (parsed.data.whatsappChannelUrl?.trim() && !channelUrl) {
    return NextResponse.json(
      { error: "Le lien de la chaîne WhatsApp doit commencer par https:// ou http://." },
      { status: 400 }
    );
  }

  const cleanCode = parsed.data.clubAccessCode?.trim() || null;
  if (cleanCode && cleanCode.length < 4) {
    return NextResponse.json(
      { error: "Le Pass Club doit contenir au moins 4 caractères." },
      { status: 400 }
    );
  }

  const db = requireDb();
  await db
    .insert(clubSettings)
    .values({
      key: "global",
      clubAccessCode: cleanCode,
      communityPublicRead: parsed.data.communityPublicRead,
      whatsappGroupUrl: groupUrl,
      whatsappChannelUrl: channelUrl,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: clubSettings.key,
      set: {
        clubAccessCode: cleanCode,
        communityPublicRead: parsed.data.communityPublicRead,
        whatsappGroupUrl: groupUrl,
        whatsappChannelUrl: channelUrl,
        updatedAt: new Date(),
      },
    });

  await db.insert(auditLogs).values({
    action: "update_club_settings",
    entityType: "club_setting",
    entityId: "global",
    reason: parsed.data.communityPublicRead
      ? "Lecture publique activée (A1)"
      : "Espace club privé (A2)",
    details: {
      hasAccessCode: Boolean(cleanCode),
      communityPublicRead: parsed.data.communityPublicRead,
      hasWhatsappGroup: Boolean(groupUrl),
      hasWhatsappChannel: Boolean(channelUrl),
    },
  });

  const updated = await loadAdminClubSettings();
  return NextResponse.json({ ok: true, settings: updated });
}
