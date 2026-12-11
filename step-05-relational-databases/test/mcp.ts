import { serveMcp } from "../src/index";
import type { Identity } from "../src/identity";

type ToolResult = {
  isError?: boolean;
  content: { type: string; text: string }[];
  structuredContent?: any;
};

// Two users in two different companies. org-a has a copy of the demo sales (see
// test/database.mjs); org-b has no sales at all.
// The tests call the MCP server as if requireMcpAuth had already verified their tokens;
// test/auth.test.ts checks the real token path.
export const ALICE: Identity = { userId: "user-alice", orgId: "org-a", role: "admin", clientId: "test-client" };
export const BOB: Identity = { userId: "user-bob", orgId: "org-b", role: "member", clientId: "test-client" };

async function send(identity: Identity, method: string, params: Record<string, unknown>) {
  const res = await serveMcp(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: { host: "localhost", "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method, params }),
    }),
    identity,
  );
  const body = await res.text();
  return JSON.parse(body.startsWith("{") ? body : body.split("data: ")[1]);
}

// Sends one MCP tools/call request, the way a client would, and returns the result.
export async function callTool(name: string, args: Record<string, unknown>, as: Identity = ALICE): Promise<ToolResult> {
  const json = await send(as, "tools/call", { name, arguments: args });
  if (json.error) return { isError: true, content: [{ type: "text", text: json.error.message }] };
  return json.result as ToolResult;
}

// Sends any MCP request (for example resources/list or prompts/get) and returns
// { result } or { error }, so tests can check both outcomes.
export async function rpc(method: string, params: Record<string, unknown> = {}, as: Identity = ALICE): Promise<{ result?: any; error?: any }> {
  return send(as, method, params);
}
