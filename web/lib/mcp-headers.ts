/** Headers an MCP client sends with every request to /mcp. */
export const MCP_HEADERS = {
  username: "X-CTF-Username",
  session: "X-CTF-Session",
} as const;
