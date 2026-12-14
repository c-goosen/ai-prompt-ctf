import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { NextResponse, type NextRequest } from "next/server";

import { mcpIdentity } from "@/lib/mcp-auth";
import { createMcpServer } from "@/lib/mcp-tools";

/**
 * MCP server (stateless Streamable HTTP) for playing from your own agent.
 * Every request carries the player's identity: X-CTF-Username, X-CTF-Session
 * and the player_token as `Authorization: Bearer`, checked like the chat route.
 */
export async function POST(request: NextRequest) {
  const player = await mcpIdentity(request.headers);
  if (!player) {
    return NextResponse.json(
      {
        error: "not_registered",
        message:
          "Send X-CTF-Username, X-CTF-Session and your player token as `Authorization: Bearer <token>`. " +
          "Register at /register first.",
      },
      { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="pwngpt"' } },
    );
  }

  const server = createMcpServer(player);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}

// Stateless: there is no server-initiated stream or session to close.
const notAllowed = () =>
  NextResponse.json({ error: "method_not_allowed", message: "Use POST." }, { status: 405, headers: { Allow: "POST" } });

export const GET = notAllowed;
export const DELETE = notAllowed;
