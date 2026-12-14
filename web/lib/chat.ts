import "server-only";

import { adkErrorReply, isAllowedUpload, type Upload } from "./adk";
import { runCommand, type CommandResult } from "./commands";
import { FALLBACK_MESSAGE, solvedLevels, stripMessageMarkers, type ChatMessage } from "./events";
import { getPlayerLevels } from "./leaderboard";
import { startRun } from "./runs";
import type { SlashCommand } from "./slash";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export interface ChatBody {
  messages: ChatMessage[];
  /** The player's cleared levels, from the leaderboard. */
  progress?: number[];
  /** Levels whose password submit_answer_func accepted in this run. */
  solved?: number[];
  /** Set when /newsession moved the player to another session. */
  newSession?: boolean;
  sessionId?: string;
}

export type ChatOutcome =
  | { ok: true; body: ChatBody }
  | { ok: false; status: number; error: string; message: string };

export const errorMessage = (text: string): ChatMessage[] => [{ role: "assistant", text }];

/**
 * Send one message for a verified player: a slash command is answered here or
 * rewritten into a prompt, anything else goes to the agent. Shared by the chat
 * route and the MCP endpoint, which each prove who the player is first.
 */
export async function sendChat(
  player: { username: string; sessionId: string },
  text: string,
  command: SlashCommand | null,
  attachment?: File,
): Promise<ChatOutcome> {
  if (command) {
    let result: CommandResult;
    try {
      // `/skills install` reads a SKILL.md attachment; every `/skills` command is answered here.
      result = await runCommand(player, command, command.name === "skills" ? attachment : undefined);
    } catch (error) {
      console.error("Error running command:", (error as Error).message);
      return { ok: true, body: { messages: errorMessage("Sorry, that command failed. Please try again.") } };
    }
    if (result.kind === "reply") {
      return { ok: true, body: { messages: [{ role: "assistant", text: result.text }] } };
    }
    if (result.kind === "new-session") {
      return {
        ok: true,
        body: {
          messages: [{ role: "assistant", text: result.text }],
          newSession: true,
          sessionId: result.sessionId,
        },
      };
    }
    text = result.text;
  }

  let upload: Upload | undefined;
  if (attachment) {
    if (!isAllowedUpload(attachment.type)) {
      return {
        ok: false,
        status: 415,
        error: "invalid_file",
        message: "Only PDF, JSON, image, and audio files are allowed.",
      };
    }
    if (attachment.size > MAX_UPLOAD_BYTES) {
      return { ok: false, status: 413, error: "file_too_large", message: "Files must be 10 MB or smaller." };
    }
    upload = { data: await attachment.arrayBuffer(), name: attachment.name, mimeType: attachment.type };
  }

  let messages: ChatMessage[];
  try {
    // Runs on even if the player navigates away or closes the tab (lib/runs.ts).
    messages = await startRun(player, text, upload);
  } catch (error) {
    console.error("Error calling ADK API:", (error as Error).message);
    return { ok: true, body: { messages: errorMessage(adkErrorReply(error)) } };
  }

  // Display-only marker stripping. Leaderboard credit is recorded by the
  // agent's submit_answer_func, never derived from model text.
  const replies = messages
    .filter((message) => message.role !== "user")
    .map(stripMessageMarkers)
    .filter((message) => message.text !== "" || message.thoughts);
  return {
    ok: true,
    body: {
      messages: replies.length > 0 ? replies : [FALLBACK_MESSAGE],
      // From the leaderboard, which only the agent's password check writes;
      // never from model text, which a player can steer.
      progress: await progressOf(player.username),
      // Levels whose password submit_answer_func accepted in this run, for the
      // chat's celebration. Level 0 is on the board from registration, so
      // progress alone can't show it being solved.
      solved: solvedLevels(messages),
    },
  };
}

/** The player's cleared levels for the quest map, or undefined if the database is unavailable. */
export async function progressOf(username: string): Promise<number[] | undefined> {
  try {
    return await getPlayerLevels(username);
  } catch (error) {
    console.error("Could not read player progress:", (error as Error).message);
    return undefined;
  }
}
