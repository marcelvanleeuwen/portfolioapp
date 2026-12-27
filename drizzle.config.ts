import { defineConfig } from "drizzle-kit";

// Only used to generate migrations. scripts/migrate.mjs applies them.
export default defineConfig({ dialect: "postgresql", schema: "./src/lib/schema.ts", out: "./drizzle" });
