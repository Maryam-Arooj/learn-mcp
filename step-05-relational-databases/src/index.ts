// Step 05: the signed-in MCP server from step 04, now answering from a sales database
// in Neon Postgres. Sign-in (users, companies, roles) stays in D1; the KV notes are gone.
//
//   Tools (all read-only, each scoped to the caller's company):
//     describe_schema            the tables, columns and keys of the 3NF design
//     answer_business_question   one of ten named questions, each a fixed SQL query
//     compare_designs            the same question on the flat spreadsheet and on the 3NF tables
//     list_company_members       admins only (from step 04)
//
// The model never sends SQL. Every query is written in src/sales.ts and takes the company
// from the verified access token.
import { env } from "cloudflare:workers";
import { createMcpHandler } from "agents/mcp/server";
import { McpServer, type McpRequestContext } from "@modelcontextprotocol/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { z } from "zod";
import { createAuth, mcpResource, type Auth } from "./auth";
import { listCompanyMembers, resolveIdentity, type Identity, type TokenClaims } from "./identity";
import { consentPage, loginPage } from "./pages";
import { withDb } from "./db";
import {
  answerQuestion,
  compareDesigns,
  COMPARISON_NAMES,
  COMPARISONS,
  describeSchema,
  QUESTION_NAMES,
  QUESTIONS,
} from "./sales";

// A recoverable error: the model reads the text and can try again.
function toolError(message: string) {
  return { isError: true, content: [{ type: "text" as const, text: message }] };
}

// The verified identity travels from the /mcp route to the tools inside AuthInfo.extra.
function identityFrom(ctx: McpRequestContext): Identity {
  const identity = ctx.authInfo?.extra?.identity as Identity | undefined;
  if (!identity) throw new Error("No verified identity on this request.");
  return identity;
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

// Lists the ten questions in the tool description, so the model can pick the right one.
const questionList = QUESTION_NAMES.map((q) => `- ${q}: ${QUESTIONS[q].description}`).join("\n");
const comparisonList = COMPARISON_NAMES.map((c) => `- ${c}: ${COMPARISONS[c]}`).join("\n");

// Factory: a brand-new MCP server for every request (stateless), built for one caller.
function buildServer(ctx: McpRequestContext): McpServer {
  const identity = identityFrom(ctx);
  const server = new McpServer({ name: "learn-mcp-step-05", version: "1.0.0" });

  server.registerTool(
    "describe_schema",
    {
      title: "Describe the sales database",
      description:
        "Show the sales database's design: each table (customers, categories, products, orders, order_items) with its columns, " +
        "primary key, foreign keys, unique and check constraints. Use this when the user asks how the data is organized, " +
        "what a table holds, or how tables are linked. It returns the structure only, no rows.",
      inputSchema: z.object({}),
      outputSchema: z.object({
        tables: z.array(
          z.object({
            table: z.string(),
            columns: z.array(z.object({ name: z.string(), type: z.string(), nullable: z.boolean() })),
            primaryKey: z.array(z.string()),
            foreignKeys: z.array(z.object({ columns: z.array(z.string()), references: z.string() })),
            unique: z.array(z.array(z.string())),
            checks: z.array(z.string()),
          }),
        ),
      }),
      annotations: READ_ONLY,
    },
    async () => {
      const tables = await withDb(env.DATABASE_URL, (db) => describeSchema(db));
      const text = tables
        .map(
          (t) =>
            `${t.table} (${t.columns.map((c) => c.name).join(", ")})\n` +
            `  primary key: (${t.primaryKey.join(", ")})` +
            (t.foreignKeys.length ? `\n  foreign keys: ${t.foreignKeys.map((f) => `(${f.columns.join(", ")}) -> ${f.references}`).join("; ")}` : "") +
            (t.unique.length ? `\n  unique: ${t.unique.map((u) => `(${u.join(", ")})`).join("; ")}` : "") +
            (t.checks.length ? `\n  checks: ${t.checks.join("; ")}` : "") +
            `\n  not null: ${t.columns.filter((c) => !c.nullable).map((c) => c.name).join(", ")}`,
        )
        .join("\n");
      return { content: [{ type: "text", text }], structuredContent: { tables } };
    },
  );

  server.registerTool(
    "answer_business_question",
    {
      title: "Answer a business question",
      description:
        "Answer one of these questions about the user's own company's sales, from the database:\n" +
        questionList +
        "\nPick the question that matches what the user asked. Amounts are in Pakistani rupees. " +
        "If none of them fits, say so instead of guessing.",
      inputSchema: z.object({
        question: z.enum(QUESTION_NAMES).describe("Which question to answer."),
        limit: z.number().int().min(1).max(50).default(10).describe("The most rows to return, 1 to 50. Defaults to 10."),
      }),
      outputSchema: z.object({ question: z.string(), rows: z.array(z.record(z.string(), z.unknown())) }),
      annotations: READ_ONLY,
    },
    async ({ question, limit }) => {
      const rows = await withDb(env.DATABASE_URL, (db) => answerQuestion(db, identity.orgId, question, limit));
      if (rows.length === 0) {
        return {
          content: [{ type: "text", text: `No data for ${question} yet: this company has no sales in the database.` }],
          structuredContent: { question, rows },
        };
      }
      return {
        content: [{ type: "text", text: `${QUESTIONS[question].description}\n${JSON.stringify(rows, null, 1)}` }],
        structuredContent: { question, rows },
      };
    },
  );

  server.registerTool(
    "compare_designs",
    {
      title: "Compare the flat spreadsheet with the normalized design",
      description:
        "Ask the same question of the original flat spreadsheet (staging.flat_sales) and of the normalized (3NF) tables, " +
        "and explain the difference. Use this when the user asks why the old spreadsheet gave odd or conflicting answers, " +
        "or why the data was normalized. Questions:\n" +
        comparisonList,
      inputSchema: z.object({
        question: z.enum(COMPARISON_NAMES).describe("Which question to compare."),
      }),
      outputSchema: z.object({ question: z.string(), flat: z.unknown(), normalized: z.unknown(), anomaly: z.string() }),
      annotations: READ_ONLY,
    },
    async ({ question }) => {
      const result = await withDb(env.DATABASE_URL, (db) => compareDesigns(db, identity.orgId, question));
      const text =
        `${result.question}\n\nFlat spreadsheet:\n${JSON.stringify(result.flat, null, 1)}\n\n` +
        `Normalized tables:\n${JSON.stringify(result.normalized, null, 1)}\n\n${result.anomaly}`;
      return { content: [{ type: "text", text }], structuredContent: result };
    },
  );

  // ADMIN ONLY (from step 04): the people in the caller's company. The role is checked
  // here, on every call, from the membership table in D1.
  server.registerTool(
    "list_company_members",
    {
      title: "List company members (admins only)",
      description:
        "List the people in the user's company with their email and role (admin or member). " +
        "Only company admins may use this; for anyone else it returns a permission error.",
      inputSchema: z.object({}),
      outputSchema: z.object({
        members: z.array(z.object({ name: z.string(), email: z.string(), role: z.string(), joinedAt: z.string() })),
      }),
      annotations: READ_ONLY,
    },
    async () => {
      if (identity.role !== "admin") {
        return toolError(
          "403 Forbidden: only company admins can list the company's members. Your role is member. Ask an admin of your company if you need this.",
        );
      }
      const members = await listCompanyMembers(env.AUTH_DB, identity.orgId);
      const lines = members.map((m) => `- ${m.name} <${m.email}> (${m.role})`).join("\n");
      return {
        content: [{ type: "text", text: `${members.length} member(s) in your company:\n${lines}` }],
        structuredContent: { members },
      };
    },
  );

  return server;
}

// The handler is created once. It holds only the factory, never request data.
const handler = createMcpHandler(buildServer, { route: "/mcp" });

// Serves one MCP request for an identity that has already been verified.
// Exported so the tests can call the tools as two different users.
export function serveMcp(request: Request, identity: Identity, token = "verified"): Promise<Response> {
  return handler.fetch(request, {
    authInfo: { token, clientId: identity.clientId || "unknown", scopes: [], extra: { identity } },
  });
}

// One auth server per Worker isolate, built on first use from the Worker's settings.
let authInstance: Auth | undefined;
function getAuth(): Auth {
  authInstance ??= createAuth(env);
  return authInstance;
}

// /mcp: check the bearer token, then look the caller up in D1.
function protectedMcp(request: Request): Promise<Response> {
  const auth = getAuth();
  const guarded = requireMcpAuth(
    auth,
    async (req, claims) => {
      const identity = await resolveIdentity(env.AUTH_DB, claims as TokenClaims);
      if (!identity) {
        // A valid token, but the user is no longer in the company they connected as.
        return Response.json(
          { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Forbidden: you are not a member of this company any more." } },
          { status: 403 },
        );
      }
      const token = req.headers.get("authorization")?.replace(/^(Bearer|DPoP)\s+/i, "") ?? "";
      return serveMcp(req, identity, token);
    },
    { resource: mcpResource(env.BETTER_AUTH_URL) },
  );
  return guarded(request);
}

export default {
  async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname === "/mcp") {
      // CORS preflight carries no token; let the MCP handler answer it.
      if (request.method === "OPTIONS") return handler.fetch(request);
      return protectedMcp(request);
    }
    if (pathname === "/login" && request.method === "GET") return loginPage();
    if (pathname === "/consent" && request.method === "GET") return consentPage();

    // Better Auth: sign-in, OAuth (authorize, token, consent), JWKS, and the discovery
    // documents clients read after the first 401:
    //   /.well-known/oauth-protected-resource[/mcp]   which auth server protects /mcp
    //   /.well-known/oauth-authorization-server[...]  where to sign in and get tokens
    if (pathname.startsWith("/api/auth/") || pathname.startsWith("/.well-known/")) {
      return getAuth().handler(request);
    }

    if (pathname === "/") {
      return new Response(
        "Stockroom sales MCP server (Step 05). Add " + mcpResource(env.BETTER_AUTH_URL) + " as a connector in Claude or ChatGPT.\n",
        { headers: { "content-type": "text/plain; charset=utf-8" } },
      );
    }
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
