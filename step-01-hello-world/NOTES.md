# Step 01: Hello World: Notes

**Live MCP URL:** https://learn-mcp-step-01.maryam0099.workers.dev/mcp

## Checklist

- [x] Code is in this step folder
- [x] No secrets committed (this step needs no secrets)
- [x] Deployed to my Cloudflare account; the `/mcp` URL works
- [x] Works in Claude (`claude.png`)
- [x] Works in ChatGPT (`chatgpt.png`)
- [x] Tested with the MCP Inspector
- [x] Concurrency test passes (`npm test`)
- [x] Live URL at the top of this file
- [x] Reflection lines written
- [x] Tagged `step-01-done` and pushed

## What I built

A stateless remote MCP server on Cloudflare Workers, served at `/mcp` over Streamable HTTP, with two read-only tools:

| Tool | Input | Output |
| --- | --- | --- |
| `greet` | `name` (required string) | `Hello, <name>! Welcome to Stockroom.` |
| `get_time` | `timezone` (optional IANA name, default UTC) | The current time in that zone, or a clear, recoverable error for an invalid zone |

**Stack:** `agents` 0.34.1 (`createMcpHandler` from `agents/mcp/server`), `@modelcontextprotocol/server` 2.4.0 (MCP SDK v2), `zod` 4.6.7, `wrangler` 4.171.0, TypeScript 7 (type-check only), Vitest 5 with `@cloudflare/vitest-plugin`.

## Files

| File | Purpose |
| --- | --- |
| `src/index.ts` | The server: a factory that builds a new `McpServer` and registers both tools, and the handler created once at module level |
| `wrangler.jsonc` | Worker name `learn-mcp-step-01`, entry point, `compatibility_date` 2026-12-04 (UTC) |
| `package.json` | Pinned dependencies and the `dev`, `deploy`, `typecheck` and `test` scripts |
| `tsconfig.json` | Strict type-checking with `moduleResolution: "bundler"`, no emit (Wrangler bundles the code) |
| `vitest.config.ts`, `test/greet.test.ts` | Runs 20 concurrent `greet` calls inside the Workers runtime and checks each caller gets its own name back |

## Key design decision: stateless by construction

The handler is created once, but it only holds the factory function. For every request, the factory builds a fresh `McpServer` with its own tools, answers that one request and is discarded. Nothing about a request is stored in module scope.

If the `McpServer` were created once at module level instead, one Worker isolate serving many concurrent requests would share that single server, so one user's request could leak into another's response. The concurrency test is the evidence that this does not happen.

## How to run, test and deploy

```powershell
cd D:\learn-mcp\step-01-hello-world
npm install
npx wrangler dev                      # local server at http://localhost:8787/mcp
npx @modelcontextprotocol/inspector   # in a second window; add an HTTP server with the URL above
npm test                              # concurrency test
npx wrangler login                    # once
npx wrangler deploy                   # publishes https://learn-mcp-step-01.maryam0099.workers.dev/mcp
```

## Client testing

- **Claude:** added as a custom connector (Customize > Connectors > Add custom connector). Prompt: "Use the greet tool to say hello to Maryam." Claude called `greet` and returned the server's exact text.
- **ChatGPT (Free plan):** added under Plugins > Add > custom MCP server with **No authentication**. Without an explicit mention, ChatGPT answered on its own without calling the tool. Mentioning the server (`@Stockroom Step 01 use the greet tool to say hello to Maryam`) made it call `greet`, shown by the "Greeting sent" label and the server's "Welcome to Stockroom" text.
- **MCP Inspector v2.17:** connected over Streamable HTTP; `tools/list` and `tools/call` both returned OK.

## Problems and fixes

- `npm` 12 blocked install scripts for `esbuild` and `workerd`; the server still ran, so no action was needed.
- `wrangler dev` printed a `Request.cf` timeout on a slow connection; it is harmless and falls back to a placeholder.
- The workers.dev subdomain must be lowercase letters, digits or hyphens with no spaces; I chose `maryam0099`.

## Reflection

- **What I learned:** How a remote MCP server works end to end, from a tool's name, description and input schema to a public `/mcp` URL that both Claude and ChatGPT can call, and why the server must be stateless.
- **What was hard and how I got past it:** Finding the right settings in each client (the Inspector's HTTP option, Claude's Customize > Connectors, ChatGPT's Plugins); I worked through them one step at a time with screenshots.
- **What I'll learn next:** How the model decides which tool to call from its description, which is the focus of Step 02.
