# Step 03: Resources and Prompts: Notes

**Live MCP URL:** https://learn-mcp-step-03.maryam0099.workers.dev/mcp

## Checklist

- [x] Code is in this step folder
- [x] No secrets committed (this step needs no secrets; the KV namespace id is not a secret)
- [x] Deployed to my Cloudflare account; the `/mcp` URL works
- [x] Works in Claude: a note attached as a resource and the prompt run (`claude.png`)
- [x] Works in ChatGPT, or the MCP Inspector (`chatgpt.png`)
- [x] Tests pass (`npm test`, 11 of 11)
- [x] Live URL at the top of this file
- [x] Reflection lines written
- [x] Tagged `step-03-done` and pushed

## What I built

The Step 02 notes server, now offering all three MCP primitives over the same notes, stored in their own KV namespace (`learn-mcp-step-03-notes`, binding `NOTES`):

| Primitive | Who chooses it | In this server |
| --- | --- | --- |
| **Tools** | The model | `list_notes`, `get_note`, `create_note`, `delete_note` (unchanged from Step 02) |
| **Resources** | The host app or the user | Every note at `note://{id}`, through a resource template with a list callback |
| **Prompts** | The user | `summarize_notes`, with an optional `tag` argument |

### Resources

- `resources/templates/list` publishes the template `note://{id}`.
- `resources/list` returns the newest 50 notes, each with its URI, title and `text/plain` type, so a user can pick one to attach.
- `resources/read` returns the note's title and full text. An unknown id returns a "resource not found" error (`ResourceNotFoundError`) instead of empty content.

### Prompt

`summarize_notes` builds a user message that asks for a short bullet summary and a list of open actions. The notes themselves are added as **embedded resources** (`note://{id}`), so the client shows where each piece of text came from. The optional `tag` keeps only notes whose title or text contains that word (for example `coffee`). The message also says that note text is data, not instructions.

### List-changed notifications

`create_note` and `delete_note` call `handler.notify.resourcesChanged()`, which sends `notifications/resources/list_changed`. The server advertises `resources.listChanged`, so a client knows to refresh its list of notes.

The notification only reaches clients that hold a `subscriptions/listen` stream open on the same handler. Each request builds a fresh, stateless server, so there is no long-lived session to push to; the listen stream is the one place a client waits for events. This is fine for this step, because Claude and ChatGPT re-read the list when the user opens the attach menu anyway. Across many Worker instances the in-process event bus would not be shared; a shared bus is a later concern.

**How I checked it (local, `npm run dev`):** one `curl` held a `subscriptions/listen` stream open with `{"notifications":{"resourcesListChanged":true}}`, and a second `curl` called `create_note`. The stream received:

```text
notifications/subscriptions/acknowledged   {"resourcesListChanged":true}
notifications/resources/list_changed
```

## Tool, resource or prompt?

| Feature | Primitive | Why |
| --- | --- | --- |
| Create a note | Tool | It changes data, and the model decides to do it from what the user says |
| Delete a note | Tool (destructive) | It changes data and cannot be undone, so the host can ask the user first |
| List notes, read a note | Tool **and** resource | The model needs them to act on its own (tools); the user also wants to attach a specific note on purpose (resource). Both read the same KV data |
| Summarize my notes | Prompt | A task the user starts on purpose from a menu, with an optional argument |

Nothing needs to move. A possible later change: if clients show resources well, `get_note` could return a `resource_link` to `note://{id}` instead of repeating the text.

## Why prompts are rarely used today, and how skills differ

MCP prompts are still in the specification, but few servers use them. A prompt only works when the **user** finds it in a client menu and picks it, client support is uneven, and the text is fixed when the prompt is fetched. A **skill served over MCP** (Step 10) is a `skill://` resource the **model** discovers and loads only when the task needs it, so it works without the user knowing it exists, costs no context until it is used, and behaves the same across clients that support skills. For reusable procedures, skills now do the job prompts were meant for; prompts stay useful for a small, explicit "start this task" button.

## Files

| File | Purpose |
| --- | --- |
| `src/index.ts` | The server: the four tools, the `note://{id}` resource template, the `summarize_notes` prompt and the list-changed notifications |
| `src/notes.ts` | KV storage, plus `readRecentNotes` for the prompt |
| `wrangler.jsonc` | Worker `learn-mcp-step-03` with its own KV namespace |
| `test/notes.test.ts` | The five Step 02 tool tests |
| `test/resources-prompts.test.ts` | Six new tests: list and read a note resource, the template is published, resource not found, a deleted note leaves the list, the prompt is listed with an optional `tag`, and the prompt embeds the right notes |
| `test/mcp.ts` | Helpers that send MCP requests to `/mcp` |

## How to run, test and deploy

```powershell
cd D:\learn-mcp\step-03-resources-and-prompts
npm install
npm test                 # 11 tests
npx wrangler dev         # local server at http://localhost:8787/mcp
npx wrangler deploy      # publishes https://learn-mcp-step-03.maryam0099.workers.dev/mcp
```

## Client testing

- **Claude:** added the connector "Stockroom Step 03". Prompt: "Using Stockroom Step 03, create two notes ..." created "Restock coffee" and "Holiday hours" (`claude-tools.png`). In a new chat, "list all my notes, then open the first note and summarize it" listed both notes and read "Holiday hours" through its `note://{id}` resource (`claude.png`).
- **ChatGPT:** added the connector as "mcp3". "List all my notes and summarize the first one" returned both notes and a summary of "Holiday hours" (`chatgpt.png`, `chatgpt-2.png`).

## Problems and fixes

- `wrangler kv namespace create` was run from the Step 02 folder and answered "yes" to adding the binding, so it changed Step 02's `wrangler.jsonc` again. I restored that file from git and put the new id in Step 03's config. Lesson: answer **no** and add the id by hand.

## Practice

Practice: _answers to be added_

## Reflection

- **What I learned:** An MCP server offers three different things, and the difference is who chooses them: the model picks tools, the user or app attaches resources, and the user starts prompts.
- **What was hard and how I got past it:** Understanding why list-changed notifications need an open `subscriptions/listen` stream on a stateless server; I watched one arrive with two `curl` commands.
- **What I'll learn next:** Adding sign-in so each user sees only their own notes (Step 04).
