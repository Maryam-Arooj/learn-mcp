// Step 01: a minimal remote MCP server on Cloudflare Workers.
import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

// Factory: builds a brand-new MCP server for EVERY request.
// Nothing about a request is kept between calls (stateless).
function buildServer(): McpServer {
  const server = new McpServer({ name: "learn-mcp-step-01", version: "1.0.0" });

  server.registerTool(
    "greet",
    {
      title: "Greet a person",
      description:
        "Say hello to a person by name. Use this when the user asks to greet or welcome someone.",
      inputSchema: z.object({
        name: z.string().min(1).describe("The person's name, for example Maryam"),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ name }) => ({
      content: [{ type: "text", text: `Hello, ${name}! Welcome to Stockroom.` }],
    }),
  );

  server.registerTool(
    "get_time",
    {
      title: "Get the current time",
      description:
        "Get the current date and time. Use this when the user asks what time it is, optionally in a city or time zone.",
      inputSchema: z.object({
        timezone: z
          .string()
          .optional()
          .describe("IANA time zone such as Asia/Karachi or Europe/London. Defaults to UTC."),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ timezone }) => {
      const zone = timezone ?? "UTC";
      try {
        const time = new Date().toLocaleString("en-GB", { timeZone: zone });
        return { content: [{ type: "text", text: `It is ${time} in ${zone}.` }] };
      } catch {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `"${zone}" is not a valid time zone. Use an IANA name such as Asia/Karachi.`,
            },
          ],
        };
      }
    },
  );

  return server;
}

// The handler is created once. It holds no request data, only the factory.
const handler = createMcpHandler(buildServer, { route: "/mcp" });

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return handler(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
