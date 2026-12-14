import { NextResponse, type NextRequest } from "next/server";

import { authorizedIdentity, COOKIE_NAMES } from "@/lib/identity";
import { publicOrigin } from "@/lib/mcp-auth";
import { mcpSnippets } from "@/lib/mcp-setup";
import { identityCookies } from "@/lib/request-identity";

/**
 * The signed-in player's MCP connection details, including the httpOnly
 * player token, which page JavaScript can't otherwise read. Only on request
 * (the /connect page's button), never embedded in rendered HTML.
 */
export async function GET(request: NextRequest) {
  const identity = await authorizedIdentity(identityCookies(request));
  const token = request.cookies.get(COOKIE_NAMES.playerToken)?.value;
  if (!identity || !token) {
    return NextResponse.json(
      { error: "not_registered", message: "Register first." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  const setup = {
    url: `${publicOrigin(request.headers, request.url)}/mcp`,
    username: identity.username,
    sessionId: identity.sessionId,
    token,
  };
  return NextResponse.json({ ...setup, snippets: mcpSnippets(setup) }, { headers: { "Cache-Control": "no-store" } });
}
