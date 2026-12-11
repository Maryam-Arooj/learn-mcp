// The connection to Neon Postgres, the business database.
//
// node-postgres (pg) is the driver Neon recommends with Hyperdrive (step 6). On Workers it
// opens a TCP connection through Cloudflare's socket API, which needs the nodejs_compat flag.
// For now the Worker connects straight to the Neon branch with the DATABASE_URL secret;
// step 6 moves the connection behind Hyperdrive.
//
// One short-lived client per request: a Worker can't keep a connection open between
// requests, and a client must never be shared across requests.
import { Client } from "pg";

export async function withDb<T>(connectionString: string, work: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString });
  // Without a listener, a dropped connection becomes an unhandled "error" event that
  // crashes the request. With it, the error is logged and the query that was waiting fails normally.
  let closing = false;
  db.on("error", (err) => {
    // Closing the socket ourselves at the end is expected, not an error worth logging.
    if (!closing) console.error("Neon connection error:", err.message);
  });
  await db.connect();
  try {
    return await work(db);
  } finally {
    closing = true;
    await db.end().catch(() => {});
  }
}
