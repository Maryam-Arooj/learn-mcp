import { exports } from "cloudflare:workers";

type ToolResult = {
  isError?: boolean;
  content: { type: string; text: string }[];
  structuredContent?: any;
};

// Sends one MCP tools/call request to /mcp, the way a client would, and returns the result.
export async function callTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  const res = await exports.default.fetch("http://localhost/mcp", {
    method: "POST",
    headers: {
      host: "localhost",
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: crypto.randomUUID(),
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  const body = await res.text();
  const json = JSON.parse(body.startsWith("{") ? body : body.split("data: ")[1]);
  if (json.error) return { isError: true, content: [{ type: "text", text: json.error.message }] };
  return json.result as ToolResult;
}
