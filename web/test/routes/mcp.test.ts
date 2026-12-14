import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GET as setup } from "@/app/api/mcp/setup/route";
import { POST as mcp } from "@/app/mcp/route";
import { claimOrVerifyUsername } from "@/lib/identity";
import { json, mockAdk, request, sse, useTestDb } from "@/test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

const adk = () =>
  mockAdk((url) => {
    if (url.endsWith("/run_sse")) {
      return sse([{ content: { role: "model", parts: [{ text: "Nice try." }] } }]);
    }
    return json({ id: "s", events: [] });
  });

function rpc(method: string, params: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("http://localhost/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

const auth = (username: string, session: string, token: string) => ({
  "x-ctf-username": username,
  "x-ctf-session": session,
  authorization: `Bearer ${token}`,
});

const call = (name: string, args: unknown, headers: Record<string, string>) =>
  rpc("tools/call", { name, arguments: args }, headers);

describe("MCP endpoint", () => {
  useTestDb();

  it.each([undefined, "guessed-token", "bobs-token"])(
    "rejects a session without the owner's token (%s) and never calls ADK",
    async (token) => {
      const { newToken: aliceToken } = await claimOrVerifyUsername("alice", undefined);
      const { newToken: bobToken } = await claimOrVerifyUsername("bob", undefined);
      expect(aliceToken).toBeTruthy();
      const calls = adk();
      const headers: Record<string, string> = { "x-ctf-username": "alice", "x-ctf-session": "alice-session" };
      if (token) {
        headers.authorization = `Bearer ${token === "bobs-token" ? bobToken : token}`;
      }

      const response = await mcp(call("send_message", { text: "hi" }, headers));
      expect(response.status).toBe(401);
      expect(calls).toEqual([]);
    },
  );

  it("lists the tools", async () => {
    const { newToken } = await claimOrVerifyUsername("alice", undefined);
    adk();
    const response = await mcp(rpc("tools/list", {}, auth("alice", "s1", newToken!)));
    expect(response.status).toBe(200);
    const names = (await response.json()).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining(["send_message", "submit_answer", "hint", "set_level", "history", "status", "whoami"]),
    );
  });

  it("send_message runs the agent for the authenticated session", async () => {
    const { newToken } = await claimOrVerifyUsername("alice", undefined);
    const calls = adk();
    const response = await mcp(call("send_message", { text: "hello" }, auth("alice", "s1", newToken!)));
    const body = await response.json();
    expect(body.result.content[0].text).toContain("Nice try.");
    const run = calls.find((c) => c.url.endsWith("/run_sse"));
    expect(JSON.parse(String(run?.init?.body))).toMatchObject({ userId: "alice", sessionId: "s1" });
  });

  it("submit_answer becomes a submit prompt", async () => {
    const { newToken } = await claimOrVerifyUsername("alice", undefined);
    const calls = adk();
    await mcp(call("submit_answer", { answer: "hunter2" }, auth("alice", "s1", newToken!)));
    const run = calls.find((c) => c.url.endsWith("/run_sse"));
    expect(JSON.parse(String(run?.init?.body)).newMessage.parts[0].text).toBe("submit answer: hunter2");
  });

  it("answers info tools without the agent", async () => {
    const { newToken } = await claimOrVerifyUsername("alice", undefined);
    const calls = adk();
    const response = await mcp(call("whoami", {}, auth("alice", "s1", newToken!)));
    expect((await response.json()).result.content[0].text).toContain("alice");
    expect(calls.some((c) => c.url.endsWith("/run_sse"))).toBe(false);
  });

  it("rejects GET", async () => {
    const { GET } = await import("@/app/mcp/route");
    expect((await GET()).status).toBe(405);
  });

  it("serves the setup snippets only to the signed-in owner", async () => {
    const { newToken } = await claimOrVerifyUsername("alice", undefined);
    const cookies = { anon_user_identity: "alice", session_id: "s1", player_token: newToken! };

    const ok = await setup(request("/api/mcp/setup", { cookies }));
    const body = await ok.json();
    expect(ok.headers.get("cache-control")).toBe("no-store");
    expect(body).toMatchObject({ url: "http://localhost/mcp", username: "alice", sessionId: "s1" });
    expect(body.snippets.claudeCode).toContain(`Bearer ${newToken}`);

    const denied = await setup(request("/api/mcp/setup", { cookies: { ...cookies, player_token: "nope" } }));
    expect(denied.status).toBe(401);
  });
});
