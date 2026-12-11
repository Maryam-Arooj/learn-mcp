// Sets the Worker's DATABASE_URL secret to the step-05 branch (NEON_STEP05_URL in .dev.vars),
// by piping it into "wrangler secret put", so the connection string is never shown or typed.
//   npm run secret:database-url
import { spawn } from "node:child_process";
import { readDevVars } from "./migrate.mjs";

const url = process.env.NEON_STEP05_URL || readDevVars().NEON_STEP05_URL;
if (!url || url.includes("ep-example")) {
  console.error("Put the step-05 branch's connection string in .dev.vars as NEON_STEP05_URL first.");
  process.exit(1);
}
const child = spawn("npx", ["wrangler", "secret", "put", "DATABASE_URL"], { stdio: ["pipe", "inherit", "inherit"], shell: true });
child.stdin.end(url);
child.on("exit", (code) => process.exit(code ?? 1));
