import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const configured = isDatabaseConfigured();
  let database: "unconfigured" | "ok" | "error" = "unconfigured";

  if (configured) {
    try {
      const db = getDb();
      if (db) {
        await db.execute(sql`select 1`);
        database = "ok";
      }
    } catch {
      database = "error";
    }
  }

  return NextResponse.json({
    status: "ok",
    database,
    lichessTokenConfigured: Boolean(process.env.LICHESS_API_TOKEN),
  });
}
