// A deliberately BAD tool design, kept only for comparison (see DESIGN-COMPARISON.md).
// It is never registered on the real server.
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

export function registerBadNotesTool(server: McpServer, kv: KVNamespace): void {
  server.registerTool(
    "notes", // vague name: is it list, read, create or delete?
    {
      // no title, no description: the model has to guess when to call it
      inputSchema: z.object({
        action: z.string(), // any string, not an enum of the allowed actions
        data: z.any(), // anything at all, nothing is validated
      }),
      // no annotations: a host can't tell a harmless read from a delete
    },
    async ({ action, data }) => {
      if (action === "list") {
        const page = await kv.list({ prefix: "note:" });
        // returns every key as raw JSON, with no paging and no readable summary
        return { content: [{ type: "text", text: JSON.stringify(page) }] };
      }
      if (action === "get") {
        const value = await kv.get("note:" + data);
        // a missing note comes back as the text "null": the model can't tell why
        return { content: [{ type: "text", text: String(value) }] };
      }
      if (action === "delete") {
        await kv.delete("note:" + data);
        return { content: [{ type: "text", text: "ok" }] };
      }
      // unknown actions throw, which reaches the model as an unhelpful failure
      throw new Error("bad action");
    },
  );
}
