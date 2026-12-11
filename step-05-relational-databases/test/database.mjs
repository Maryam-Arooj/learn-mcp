// Creates a fresh, throwaway Postgres database for one test run, applies every migration,
// and drops it again at the end. Tests run against real Postgres, not a mock, because a
// mock can't catch a wrong SQL statement.
//
// Where it creates the database:
//   TEST_DATABASE_URL if set, otherwise DATABASE_URL from .dev.vars (your step-05-dev
//   Neon branch), otherwise a local Postgres at localhost:5432.
// The run's database is called learn_mcp_test_<timestamp>; your own data is never touched.
import pg from "pg";
import { migrate, readDevVars } from "../scripts/migrate.mjs";

export function adminUrl() {
  return process.env.TEST_DATABASE_URL || readDevVars().DATABASE_URL || "postgres://postgres:postgres@localhost:5432/postgres";
}

async function admin(sql) {
  const client = new pg.Client({ connectionString: adminUrl() });
  client.on("error", () => {});
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

export async function createTestDatabase() {
  const name = `learn_mcp_test_${Date.now()}`;
  await admin(`CREATE DATABASE ${name}`);
  const url = new URL(adminUrl());
  url.pathname = `/${name}`;
  await migrate(url.toString(), () => {});
  // Two companies for the tests: org-a gets a copy of the demo sales, org-b has none.
  const client = new pg.Client({ connectionString: url.toString() });
  client.on("error", () => {});
  await client.connect();
  await client.query("SELECT copy_demo_company('org-a')");
  await client.end();
  return { name, url: url.toString() };
}

export async function dropTestDatabase(name) {
  if (!/^learn_mcp_test_\d+$/.test(name)) return; // never drop anything else
  await admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
}
