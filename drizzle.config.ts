import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

// Charge .env.local puis .env (si présents) sans écraser les variables déjà définies.
for (const envFile of [".env.local", ".env"]) {
  if (existsSync(envFile) && typeof process.loadEnvFile === "function") {
    try {
      process.loadEnvFile(envFile);
    } catch {
      // Ignore les erreurs de lecture éventuelles.
    }
  }
}

export default defineConfig({
  schema: "./db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
  },
  strict: true,
  verbose: true,
});
