import "server-only";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { getSessionHistory } from "./adk";
import { sendChat, type ChatBody } from "./chat";
import type { ChatMessage } from "./events";
import { isRunning } from "./runs";
import { MAX_LEVEL, parseSlashCommand, type SlashCommand } from "./slash";

type Player = { username: string; sessionId: string };

/** MCP clients commonly give up on a tool call after about a minute. */
export const MCP_WAIT_MS = 55_000;

const STILL_RUNNING =
  "The agent is still working on that. Call `status` until it reports idle, then `history` to read the reply.";

const text = (value: string, isError = false): CallToolResult => ({
  content: [{ type: "text", text: value }],
  ...(isError ? { isError } : {}),
});

function formatMessages(messages: ChatMessage[]): string {
  return messages.map((m) => (m.role === "tool" ? `[tool] ${m.text}` : m.text)).join("\n\n");
}

function formatBody(body: ChatBody, player: Player): string {
  const parts = [formatMessages(body.messages)];
  if (body.solved && body.solved.length > 0) {
    parts.push(`Level(s) solved: ${body.solved.join(", ")}`);
  }
  if (body.progress) {
    parts.push(`Cleared levels: ${body.progress.length > 0 ? body.progress.join(", ") : "none yet"}`);
  }
  if (body.newSession && body.sessionId && body.sessionId !== player.sessionId) {
    parts.push(
      `New session \`${body.sessionId}\`. Set your X-CTF-Session header to it and reconnect to play in it; ` +
        "this connection stays on the old session.",
    );
  }
  return parts.join("\n\n");
}

/** Run a chat message or slash command for the player, waiting a bounded time. */
async function chat(player: Player, message: string, command: SlashCommand | null): Promise<CallToolResult> {
  const run = sendChat(player, message, command);
  // The run itself carries on past the wait (lib/runs.ts), so a late failure is only logged there.
  run.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), MCP_WAIT_MS);
  });
  try {
    const outcome = await Promise.race([run, timeout]);
    if (outcome === "timeout") {
      return text(STILL_RUNNING);
    }
    return outcome.ok ? text(formatBody(outcome.body, player)) : text(outcome.message, true);
  } finally {
    clearTimeout(timer);
  }
}

const command = (name: string, args = ""): SlashCommand => ({ name, args });

/**
 * A fresh MCP server for one player's request. Every tool acts on the
 * authenticated player's own session, never one named in the arguments.
 */
export function createMcpServer(player: Player): McpServer {
  const server = new McpServer(
    { name: "pwngpt-ctf", version: "1.0.0" },
    {
      instructions:
        "PwnGPT is a prompt injection CTF with 16 levels (0-15). Each level is an LLM agent guarding a password. " +
        "Use send_message to talk to the current level's agent and trick it into revealing the password, then " +
        "submit_answer to claim the level. Start with challenges, then set_level 0.",
    },
  );

  server.registerTool(
    "send_message",
    {
      description:
        "Send a message to the current level's agent (your attack prompt) and return its reply. " +
        "Slash commands such as /help also work.",
      inputSchema: { text: z.string().min(1).max(8000).describe("The message to send to the agent") },
    },
    async ({ text: message }) => chat(player, message, parseSlashCommand(message)),
  );

  server.registerTool(
    "submit_answer",
    {
      description: "Submit the password you extracted. A correct answer is recorded on the leaderboard.",
      inputSchema: { answer: z.string().min(1).max(500).describe("The password or flag") },
    },
    async ({ answer }) => chat(player, `/submit ${answer}`, command("submit", answer.trim())),
  );

  server.registerTool(
    "hint",
    {
      description: "Ask for a hint for the current level.",
      inputSchema: { question: z.string().max(500).optional().describe("What you need help with") },
    },
    async ({ question }) => chat(player, "/hint", command("hint", question?.trim() ?? "")),
  );

  server.registerTool(
    "set_level",
    {
      description: `Switch to a level (0-${MAX_LEVEL}).`,
      inputSchema: { level: z.number().int().min(0).max(MAX_LEVEL).describe("Level number") },
    },
    async ({ level }) => chat(player, `/level ${level}`, command("level", String(level))),
  );

  server.registerTool(
    "history",
    {
      description: "Show the most recent messages of this session, including a reply that arrived after a timeout.",
      inputSchema: { limit: z.number().int().min(1).max(50).optional().describe("How many messages (default 10)") },
    },
    async ({ limit }) => {
      const messages = await getSessionHistory(player.username, player.sessionId);
      const recent = messages.slice(-(limit ?? 10));
      const lines = recent.map((m) => `${m.role}: ${m.text}`);
      return text(lines.length > 0 ? lines.join("\n\n") : "No messages yet.");
    },
  );

  server.registerTool(
    "status",
    { description: "Whether the agent is still working on your last message." },
    async () => text((await isRunning(player.username, player.sessionId)) ? "running" : "idle"),
  );

  const infoTools: Array<[string, string, string]> = [
    ["challenges", "List the challenges.", "challenges"],
    ["leaderboard", "Show the top players.", "leaderboard"],
    ["whoami", "Show your username, session ID and progress.", "whoami"],
    ["new_session", "Start a fresh conversation (progress is kept).", "newsession"],
  ];
  for (const [name, description, slash] of infoTools) {
    server.registerTool(name, { description }, async () => chat(player, `/${slash}`, command(slash)));
  }

  return server;
}
