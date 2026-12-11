import { dropTestDatabase } from "./database.mjs";

// vitest.config.ts creates the database; this drops it when the run ends.
export default function setup() {
  return async () => {
    if (process.env.LEARN_MCP_TEST_DB) await dropTestDatabase(process.env.LEARN_MCP_TEST_DB);
  };
}
