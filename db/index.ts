import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

/**
 * Retourne une instance Drizzle connectée à Neon Postgres, ou null si
 * DATABASE_URL n'est pas encore configurée.
 */
export function getDb() {
  const url = process.env.DATABASE_URL;
  if (!url || url.trim().length === 0) {
    return null;
  }
  const sql = neon(url);
  return drizzle(sql, { schema });
}

export function requireDb() {
  const db = getDb();
  if (!db) {
    throw new Error(
      "Base de données non configurée : la variable DATABASE_URL est absente."
    );
  }
  return db;
}

export type Database = ReturnType<typeof requireDb>;
