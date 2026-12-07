# Step 02: Tool Design: Notes

**Live MCP URL:** https://learn-mcp-step-02.maryam0099.workers.dev/mcp

## Checklist

- [x] Code is in this step folder
- [x] No secrets committed (this step needs no secrets; the KV namespace id is not a secret)
- [x] Deployed to my Cloudflare account; the `/mcp` URL works
- [x] Works in Claude (`claude.png`)
- [x] Works in ChatGPT (`chatgpt.png`)
- [x] Tested with the MCP Inspector
- [x] Tests pass (`npm test`, 5 of 5)
- [x] Live URL at the top of this file
- [x] Reflection lines written
- [ ] Tagged `step-02-done` and pushed
- [x] Model picks the right notes tool

## What I built

A stateless remote MCP server on Cloudflare Workers with four notes tools. Notes are stored in Cloudflare Workers KV (binding `NOTES`, namespace `learn-mcp-step-02-notes`).

| Tool | Input | What it does | Annotations |
| --- | --- | --- | --- |
| `list_notes` | `limit` (1 to 50, default 20), optional `cursor` | Lists note summaries (id, title, creation time), newest first, one page at a time | `readOnlyHint` |
| `get_note` | `id` (UUID) | Returns one note's full text, or a recoverable error if the id does not exist | `readOnlyHint` |
| `create_note` | `title` (1 to 100 characters), `body` (1 to 5,000 characters) | Saves a new note and returns its id | not read-only, not destructive |
| `delete_note` | `id` (UUID) | Deletes one note | `destructiveHint`, `idempotentHint` |

Every tool returns a short text summary for people and `structuredContent` that matches an `outputSchema` for code.

## Files

| File | Purpose |
| --- | --- |
| `src/index.ts` | The server: registers the four tools with clear names, descriptions, input and output schemas, and annotations |
| `src/notes.ts` | KV storage: create, read, list (paged with a cursor) and delete notes |
| `src/bad-design.ts` | A deliberately bad single `notes` tool, kept only for comparison; it is not registered |
| `DESIGN-COMPARISON.md` | Bad design versus good design, and why the good one is called correctly more often |
| `wrangler.jsonc` | Worker name `learn-mcp-step-02` and the `NOTES` KV binding |
| `test/notes.test.ts`, `test/mcp.ts` | Five Vitest tests run inside the Workers runtime |

## Key design decisions

- **One clear job per tool.** Each name is a verb and a noun that matches how users talk ("delete my note" matches `delete_note`).
- **Descriptions say when to use the tool,** and what to call first if the id is unknown.
- **The schema rejects bad input** (an empty title, an id that is not a UUID, a `limit` outside 1 to 50) before anything reaches storage.
- **Annotations let the host protect the user:** reads can run freely, while a delete is marked destructive so the client can ask first.
- **Small results.** `list_notes` returns pages of summaries; full text comes only from `get_note`, so large results do not fill the model's context.
- **Recoverable errors.** A missing note returns `isError: true` with a message that tells the model what to do next.

## Tests

`npm test` runs five tests, all passing:

1. Creates, reads, lists and deletes a note
2. Returns a recoverable error for a note that does not exist
3. Rejects invalid input instead of saving it
4. Pages through notes with a cursor
5. Keeps 20 concurrent writers' notes separate

## How to run, test and deploy

```powershell
npx wrangler kv namespace create learn-mcp-step-02-notes   # once; put the id in wrangler.jsonc
cd D:\learn-mcp\step-02-tool-design
npm install
npm test
npx wrangler dev                      # local server at http://localhost:8787/mcp
npx @modelcontextprotocol/inspector   # in a second window; connect to the URL above
npx wrangler deploy                   # publishes https://learn-mcp-step-02.maryam0099.workers.dev/mcp
```

## Client testing

- **MCP Inspector v2.18:** connected over Streamable HTTP and listed four tools. `create_note` saved "My first note" and `list_notes` returned the saved notes. The `resources/list` and `prompts/list` errors are expected, because this step has no resources or prompts (those come in Step 03).
- **Claude:** removed the Step 01 connector and added "Stockroom Step 02". Prompt: "Using Stockroom Step 02, create a note titled "Shopping list" with the body "Milk, eggs and bread". Then list all my notes." Claude called `create_note` and then `list_notes`.
- **ChatGPT (Free plan):** added under Plugins with **No authentication** and mentioned with `@Stockroom Step 02`. It created "Homework" and listed two notes, including Claude's "Shopping list". This shows both clients use the same deployed server and the same KV namespace.

## Problems and fixes

- I first ran `wrangler kv namespace create` inside the Step 01 folder, so Wrangler added the KV binding to Step 01's `wrangler.jsonc`. I restored Step 01's file and put the namespace id in Step 02's config under the binding name `NOTES`.
- The first `npm install` stopped without finishing; running it again installed 192 packages.
- Notes created during `wrangler dev` went to a **local** KV simulation, so the deployed server started with no notes. Local and remote KV are separate.

## Reflection

- **What I learned:** The model chooses a tool only from its name, description and input schema, so clear, single-purpose tools with good descriptions, strict schemas and the right annotations are what make an MCP server reliable.
- **What was hard and how I got past it:** Running commands in the right folder and keeping the local server, the Inspector and the deployed server apart; I checked the folder in the PowerShell prompt before each command and tested locally before deploying.
- **What I'll learn next:** Exposing notes as MCP resources and adding a prompt, which is Step 03.
