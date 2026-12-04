# Step 00: Readiness Check — Notes

## Tool versions (Windows, PowerShell)

| Tool | Version |
| --- | --- |
| Node.js | v26.14.0 (24.22.1 or later required, so OK) |
| npm | 12.2.1 |
| Git | 2.56.1 |
| Wrangler (`npx wrangler --version`) | 4.171.0 |

## The seven checks

| Check | Passed? | What I read |
| --- | --- | --- |
| 1. Git and GitHub | Yes: forked, cloned, committed, tagged `step-00-done` and pushed with GitHub Desktop | — |
| 2. The terminal | Yes: all tools print a version. `$env:STOCKROOM_ENV` printed `dev`, and a new window printed nothing because `$env:` only lives in that one window | — |
| 3. Reading TypeScript | Partly: understood zod checks (`int()` means whole number, so 2.5 fails) with Claude's help | Will revise 14.4, 14.8 (async/await) |
| 4. HTTP, JSON and APIs | Yes: `200 OK`, `content-type: application/json`, `default_branch: "main"`, and a fake repo gave `404 Not Found` | — |
| 5. SQL basics | Yes, on second try: `WHERE` removes the 50 order first, so result is only `Karachi Foods \| 500`. `customers.id` is the primary key, `orders.customer_id` is a foreign key | 19.3 (WHERE before GROUP BY) |
| 6. Keeping secrets safe | Yes: `.gitignore` lines 11–13 ignore `.dev.vars`. Locally from `.dev.vars`, production via `wrangler secret put NEON_URL`. Leaked key: rotate it first | — |
| 7. Working with Claude | Yes: Claude works in my `D:\learn-mcp` folder, `build-mcp-server` skill is available (remote server over HTTP for Claude and ChatGPT), and Claude never committed or pushed | — |

## Reflection

- **What I learned:** HTTP status codes (200 found, 404 not found), and that secrets stay in `.dev.vars`, which git ignores.
- **What was hard and how I got past it:** The SQL question; I worked through each order step by step to see why `WHERE` removes Lahore Traders.
- **What I'll learn next:** async/await in TypeScript before Step 01.
