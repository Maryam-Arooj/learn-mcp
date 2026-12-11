// Applies the numbered SQL files in db/migrations/ to a Neon (Postgres) database, once
// each and in order, and records which ones ran in the table schema_migrations.
//
//   npm run db:migrate              the dev branch:     DATABASE_URL in .dev.vars
//   npm run db:migrate -- --prod    the step-05 branch: NEON_STEP05_URL in .dev.vars
//
// The connection strings are read from .dev.vars (git-ignored), never typed on the
// command line, so they don't end up in your shell history or a screenshot.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const MIGRATIONS_DIR = path.join(root, "db", "migrations");

// Reads KEY=value lines from .dev.vars.
export function readDevVars(file = path.join(root, ".dev.vars")) {
  const vars = {};
  let text = "";
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return vars;
  }
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) vars[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return vars;
}

export function migrationFiles() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{3}_.+\.sql$/.test(f))
    .sort();
}

// Applies every migration that has not run yet. Each file runs in its own transaction,
// so a file either applies completely or not at all.
export async function migrate(connectionString, log = console.log) {
  const client = new pg.Client({ connectionString });
  client.on("error", (err) => log(`Database connection error: ${err.message}`));
  await client.connect();
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      filename   text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const done = new Set((await client.query("SELECT filename FROM schema_migrations")).rows.map((r) => r.filename));
    let applied = 0;
    for (const file of migrationFiles()) {
      if (done.has(file)) continue;
      const sql = readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (filename) VALUES ($1)", [file]);
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`${file} failed: ${err.message}`);
      }
      log(`applied ${file}`);
      applied++;
    }
    log(applied === 0 ? "Nothing to apply: the database is up to date." : `${applied} migration(s) applied.`);
  } finally {
    await client.end();
  }
}

// Run from the command line.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const prod = process.argv.includes("--prod");
  const key = prod ? "NEON_STEP05_URL" : "DATABASE_URL";
  const url = process.env[key] || readDevVars()[key];
  if (!url) {
    console.error(`${key} is not set. Add it to .dev.vars (see .dev.vars.example).`);
    process.exit(1);
  }
  console.log(`Migrating the ${prod ? "step-05" : "dev"} branch (${new URL(url).hostname})...`);
  migrate(url).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
