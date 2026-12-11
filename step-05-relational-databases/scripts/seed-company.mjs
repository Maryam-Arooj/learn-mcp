// Copies the demo company's sales into your own company, so your signed-in account sees data.
//
//   npm run db:seed -- <your-company-id>           dev branch (DATABASE_URL)
//   npm run db:seed -- <your-company-id> --prod    step-05 branch (NEON_STEP05_URL)
//
// Find your company id with:
//   npx wrangler d1 execute learn-mcp-step-05-auth --remote --command "SELECT id, name FROM organization"
import pg from "pg";
import { readDevVars } from "./migrate.mjs";

const args = process.argv.slice(2);
const prod = args.includes("--prod");
const orgId = args.find((a) => !a.startsWith("--"));
if (!orgId) {
  console.error("Usage: npm run db:seed -- <your-company-id> [--prod]");
  process.exit(1);
}
const key = prod ? "NEON_STEP05_URL" : "DATABASE_URL";
const url = process.env[key] || readDevVars()[key];
if (!url) {
  console.error(`${key} is not set. Add it to .dev.vars.`);
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
client.on("error", (err) => console.error(`Database connection error: ${err.message}`));
await client.connect();
try {
  const { rows } = await client.query("SELECT copy_demo_company($1) AS orders", [orgId]);
  const n = rows[0].orders;
  console.log(n === 0 ? `Company ${orgId} already has data; nothing copied.` : `Copied the demo data into ${orgId}: ${n} orders.`);
} finally {
  await client.end();
}
