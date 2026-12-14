import "server-only";

import { authorizedIdentity } from "./identity";
import { MCP_HEADERS } from "./mcp-headers";

/**
 * The player an MCP request acts as, or null. Same proof as the chat route:
 * the username's player_token (as a Bearer token). A session ID alone proves
 * nothing, since players can choose their own.
 */
export async function mcpIdentity(headers: Headers): Promise<{ username: string; sessionId: string } | null> {
  const bearer = /^Bearer\s+(\S+)$/i.exec(headers.get("authorization") ?? "");
  return authorizedIdentity({
    username: headers.get(MCP_HEADERS.username) ?? undefined,
    sessionId: headers.get(MCP_HEADERS.session) ?? undefined,
    playerToken: bearer?.[1],
  });
}

/** The public base URL of this server, for setup snippets. */
export function publicOrigin(headers: Headers, fallbackUrl: string): string {
  const proto = headers.get("x-forwarded-proto")?.split(",")[0].trim();
  const host = (headers.get("x-forwarded-host") ?? headers.get("host"))?.split(",")[0].trim();
  if (host) {
    return `${proto || new URL(fallbackUrl).protocol.replace(":", "")}://${host}`;
  }
  return new URL(fallbackUrl).origin;
}
