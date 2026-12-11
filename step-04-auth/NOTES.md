# Step 04: Auth: Notes

**Live MCP URL:** https://learn-mcp-step-04.maryam0099.workers.dev/mcp

**Defence video:** https://drive.google.com/file/d/1glDcFZ0el8th9sJd6TTc2FlmX5VLA-Jx/view?usp=sharing

## Checklist

- [x] Code is in this step folder
- [x] No secrets committed (.dev.vars.example only)
- [x] Deployed to my Cloudflare, /mcp URL works
- [x] Works in claude.ai (claude.png)
- [x] Works in ChatGPT (chatgpt.png, chatgpt-2.png)
- [x] Live URL at top of this file
- [x] Reflection lines written
- [ ] Tagged and pushed
- [x] Sign-in works, each user sees only own notes
- [x] Defence video recorded, link added here

## What I built

The Step 03 notes server now sits behind sign-in. Every `/mcp` request must carry an access token, and each user sees only their own notes.

| Part | How it works |
| --- | --- |
| Authorization server | Better Auth 1.7.30 runs inside the same Worker, under `/api/auth`, with its users, sessions, companies and OAuth data in Cloudflare D1 (`learn-mcp-step-04-auth`, migration `migrations/0001_auth.sql`). |
| Sign-in pages | `/login` (sign in or create an account with email and password) and `/consent` (Allow or Deny the app). Both are plain HTML that call Better Auth's own endpoints and pass the signed OAuth query along. |
| Client registration | Client ID Metadata Documents (`@better-auth/cimd`): Claude and ChatGPT use an HTTPS URL as their `client_id` and the server fetches it. Dynamic Client Registration is off. |
| Protected resource | `/mcp` is wrapped in `requireMcpAuth`. Without a valid token it answers `401` with `WWW-Authenticate: Bearer resource_metadata=...`, which starts the client's sign-in. Tokens are bound to `https://learn-mcp-step-04.maryam0099.workers.dev/mcp` (audience). |
| Companies and roles | The `organization` plugin. A user's first sign-in creates a personal company with them as `admin`. The consent and the token carry that company as an `org_id` claim. |
| Identity in tools | The server reads the user from the token's `sub` and the company from `org_id`, never from a tool argument. The role is looked up in D1's `member` table on every request, so removing someone takes effect on their next call (403). |
| Per-user notes | KV keys are `org:<orgId>:user:<userId>:note:<id>`, so every list, read, write and delete is scoped to the caller. |
| Admin-only tool | `list_company_members` checks the role inside the handler and returns a 403-style error to members. |

Tested live with two accounts: the Claude user created "Step 4 test"; the ChatGPT user (a different account) sees 0 notes, and each is the admin of their own company.

## Tenant-isolation decisions

- **The owner comes only from the verified token.** No tool takes a user id or company id as input, so the model can't be talked into reading someone else's notes.
- **The owner is part of the storage key.** Even a bug in a tool can't list another user's notes, because the KV prefix itself is per user and per company.
- **The role is checked on every call, not cached in the token.** A token stays valid for a while, but membership is read from D1 each time.
- **Hiding a tool is not access control.** `list_company_members` is listed for everyone, and the check happens in the handler.

## Security notes

- **Secrets:** `BETTER_AUTH_SECRET` was piped straight into `wrangler secret put` and never written to a file or shown on screen. `.dev.vars` is git-ignored; only `.dev.vars.example` is committed.
- **CIMD fetch on Workers** (`src/cimd-fetch.ts`): only `https://` URLs to public host names (no IP literals, localhost or credentials in the URL), `redirect: "manual"` so redirects are never followed, and `304 Not Modified` passes through for cache revalidation. Cloudflare's outbound fetch can't reach private addresses anyway.
- **Tokens:** PKCE (S256) required, refresh tokens can't be reused (`refreshTokenReuseInterval: 0`), and the `jwt()` plugin's own `/token` endpoint is disabled so the only access tokens are the OAuth ones bound to `/mcp`.
- **Pages:** `/login` and `/consent` send `X-Frame-Options: DENY`, a strict Content-Security-Policy and `Cache-Control: no-store`.
- **Screenshots:** email addresses are blurred.
- **Known limit:** `resources/list_changed` notifications go to every listener, not only the note's owner. They carry no note data, only "the list changed".

## Problems I hit

- `npx wrangler` before `npm install` failed with `@cloudflare/workerd-windows-64 could not be found`: npx downloaded its own wrangler. Running `npm install` first fixed it.
- `wrangler dev` stopped with `ZodLazy is not a constructor` because the bundle had two copies of Zod. Fixed with `"alias": { "zod/v4": "zod" }` in `wrangler.jsonc`.
- Creating the personal company in the "user created" hook was too late: the first session already existed. It now happens in the "session create" hook.
- ChatGPT said "The MCP server denied access" while Authentication was set to "No authentication". Choosing OAuth fixed it.

## Tests

`npm test`: 30 passing, including one user unable to read, list, attach or delete another user's note; a member getting 403 from the admin tool; `/mcp` returning 401 without a token; and the full flow (sign up, authorize, consent, token, call `/mcp`, removal from the company gives 403).

## Reflection

- **What I learned:** Before this step anyone with the link could use my server and see everyone's notes. Now a person must sign in, the token says who they are and which company they belong to, and each note is saved under its owner's key, so one person can't see another person's data. I tested it with two different emails: one account had 1 note, the other had 0.
- **What was hard and how I got past it:** ChatGPT said "The MCP server denied access" because I had chosen "No authentication". Choosing OAuth brought up my login page and it worked. Understanding the code was also hard at first; thinking of it as a building (a guard checks the entry card, and every locker has its owner's name) made it clear.
- **What I'll learn next:** How to keep business data in a real relational database (Neon Postgres) and design its tables properly, which is step 5.
