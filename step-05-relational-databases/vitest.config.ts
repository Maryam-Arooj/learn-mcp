import path from "node:path";
import { defineConfig } from "vitest/config";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
// @ts-expect-error: plain JavaScript helper shared with the migration scripts
import { createTestDatabase } from "./test/database.mjs";

// Runs the tests inside the real Workers runtime, using wrangler.jsonc.
// - D1 (sign-in): the auth migrations are read here and applied in test/setup.ts.
// - Postgres (sales): a fresh database is created and migrated for this run, and
//   test/global-setup.mjs drops it at the end.
export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));
  const db = await createTestDatabase();
  process.env.LEARN_MCP_TEST_DB = db.name;
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            BETTER_AUTH_URL: "http://localhost:8787",
            BETTER_AUTH_SECRET: "test-secret-only-for-vitest-0123456789abcdef",
            DATABASE_URL: db.url,
          },
        },
      }),
    ],
    // A remote Neon branch adds a few hundred milliseconds per connection, so allow
    // 30 seconds per test instead of the default 5.
    test: { setupFiles: ["./test/setup.ts"], globalSetup: ["./test/global-setup.mjs"], testTimeout: 30_000, hookTimeout: 60_000 },
  };
});
