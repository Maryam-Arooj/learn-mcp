// Used only by the Better Auth CLI to generate the D1 migration (npm run auth:schema).
// It builds the auth server with the same plugins as the Worker, so the generated
// tables match. The D1 object is a stand-in that looks like an empty database, so the
// CLI writes the CREATE TABLE statements for every table instead of a diff.
import { betterAuth } from "better-auth";
import { authOptions } from "../src/auth";

const emptyResult = { results: [], meta: {} };
const statement = {
  bind: () => statement,
  all: async () => emptyResult,
  run: async () => emptyResult,
  first: async () => null,
  raw: async () => [],
};
const emptyD1 = {
  prepare: () => statement,
  batch: async () => [],
  exec: async () => emptyResult,
} as unknown as D1Database;

export const auth = betterAuth(
  authOptions(emptyD1, "http://localhost:8787", "schema-generation-only-not-a-real-secret-000000"),
);
