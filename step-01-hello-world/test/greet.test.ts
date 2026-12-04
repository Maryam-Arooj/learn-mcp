import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

// Sends one MCP tools/call request to /mcp and returns the greeting text.
async function callGreet(name: string): Promise<string> {
  const res = await exports.default.fetch("http://localhost/mcp", {
    method: "POST",
    headers: {
      host: "localhost",
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: name,
      method: "tools/call",
      params: { name: "greet", arguments: { name } },
    }),
  });
  const body = await res.text();
  // The reply may come as JSON or as one SSE "data:" line.
  const json = JSON.parse(body.startsWith("{") ? body : body.split("data: ")[1]);
  return json.result.content[0].text as string;
}

describe("stateless server", () => {
  it("gives 20 concurrent callers their own greeting", async () => {
    const names = Array.from({ length: 20 }, (_, i) => `User${i}`);
    const replies = await Promise.all(names.map(callGreet));
    replies.forEach((text, i) => {
      expect(text).toBe(`Hello, ${names[i]}! Welcome to Stockroom.`);
    });
  });
});
