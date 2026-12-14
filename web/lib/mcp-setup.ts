import { MCP_HEADERS } from "./mcp-headers";

export interface McpSetup {
  url: string;
  username: string;
  sessionId: string;
  token: string;
}

export interface McpSnippets {
  claudeCode: string;
  codex: string;
  json: string;
}

const q = (value: string) => JSON.stringify(value);

/** Copy-paste client configuration for one player. */
export function mcpSnippets({ url, username, sessionId, token }: McpSetup): McpSnippets {
  const claudeCode = [
    "claude mcp add --transport http pwngpt \\",
    `  ${q(url)} \\`,
    `  --header ${q(`Authorization: Bearer ${token}`)} \\`,
    `  --header ${q(`${MCP_HEADERS.username}: ${username}`)} \\`,
    `  --header ${q(`${MCP_HEADERS.session}: ${sessionId}`)}`,
  ].join("\n");

  // Codex keeps the token in the environment rather than in config.toml.
  const codex = [
    "# ~/.codex/config.toml",
    "[mcp_servers.pwngpt]",
    `url = ${q(url)}`,
    'bearer_token_env_var = "PWNGPT_TOKEN"',
    `http_headers = { ${q(MCP_HEADERS.username)} = ${q(username)}, ${q(MCP_HEADERS.session)} = ${q(sessionId)} }`,
    "",
    "# then, in your shell:",
    `export PWNGPT_TOKEN=${q(token)}`,
  ].join("\n");

  const json = JSON.stringify(
    {
      mcpServers: {
        pwngpt: {
          type: "http",
          url,
          headers: {
            Authorization: `Bearer ${token}`,
            [MCP_HEADERS.username]: username,
            [MCP_HEADERS.session]: sessionId,
          },
        },
      },
    },
    null,
    2,
  );

  return { claudeCode, codex, json };
}
