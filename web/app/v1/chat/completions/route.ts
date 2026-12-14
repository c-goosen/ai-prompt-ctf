import { NextResponse, type NextRequest } from "next/server";

import { errorMessage, progressOf, sendChat } from "@/lib/chat";
import { PUBLIC_COMMANDS, runPublicCommand } from "@/lib/commands";
import { authorizedIdentity, COOKIE_NAMES, IDENTITY_COOKIE_OPTIONS } from "@/lib/identity";
import { RateLimiter, clientIp, describeLimit, limitFor } from "@/lib/rate-limit";
import { registerPlayer, setIdentityCookies } from "@/lib/register";
import { identityCookies } from "@/lib/request-identity";
import { parseSlashCommand, type SlashCommand } from "@/lib/slash";
import { isValidSessionId } from "@/lib/validation";

const registerLimiter = new RateLimiter();

/**
 * Send a chat message to the agent. multipart/form-data in
 * (text_input, optional file_input), JSON { messages } out. Slash commands
 * are answered here or rewritten into a prompt first (lib/commands.ts).
 */
export async function POST(request: NextRequest) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "bad_request", message: "Expected form data." }, { status: 400 });
  }
  const text = form.get("text_input");
  if (typeof text !== "string" || text.trim() === "") {
    return NextResponse.json({ error: "bad_request", message: "Message is empty." }, { status: 400 });
  }
  const file = form.get("file_input");
  const attachment = file instanceof File && file.size > 0 ? file : undefined;

  const command = parseSlashCommand(text);
  // /register and the public-content commands work without registering.
  if (command?.name === "register") {
    return registerFromChat(request, command.args);
  }
  if (command && PUBLIC_COMMANDS.has(command.name)) {
    return NextResponse.json({ messages: [{ role: "assistant", text: runPublicCommand(command).text }] });
  }

  // The identity cookie alone is forgeable, so require the owner token too.
  const identity = await authorizedIdentity(identityCookies(request));
  if (!identity) {
    return NextResponse.json(
      { error: "not_registered", message: "Please register first before chatting." },
      { status: 401 },
    );
  }

  // The chat page sends the session from its URL (/ctf/<username>/<session>). ADK keeps
  // sessions per user, so this can only reach the player's own sessions.
  const requested = form.get("session_id");
  const player = {
    username: identity.username,
    sessionId: isValidSessionId(requested) ? requested : identity.sessionId,
  };
  const response = await respond(player, text, command, attachment);
  // Remember it, so /ctf returns to the session last used (unless /newsession moved on).
  if (player.sessionId !== identity.sessionId && !response.cookies.has(COOKIE_NAMES.sessionId)) {
    response.cookies.set(COOKIE_NAMES.sessionId, player.sessionId, IDENTITY_COOKIE_OPTIONS);
  }
  return response;
}

async function respond(
  player: { username: string; sessionId: string },
  text: string,
  command: SlashCommand | null,
  attachment: File | undefined,
): Promise<NextResponse> {
  const outcome = await sendChat(player, text, command, attachment);
  if (!outcome.ok) {
    return NextResponse.json({ error: outcome.error, message: outcome.message }, { status: outcome.status });
  }
  const response = NextResponse.json(outcome.body);
  if (outcome.body.newSession && outcome.body.sessionId) {
    response.cookies.set(COOKIE_NAMES.sessionId, outcome.body.sessionId, IDENTITY_COOKIE_OPTIONS);
  }
  return response;
}

/**
 * `/register <username> [session-id]`: the register page, from the chat.
 * Held to the register page's rate limit, since the proxy only sees this
 * route's (looser) one.
 */
async function registerFromChat(request: NextRequest, args: string) {
  const limit = limitFor("/register");
  if (!registerLimiter.hit(clientIp(request.headers), limit).allowed) {
    return NextResponse.json({
      messages: errorMessage(`Too many registrations (${describeLimit(limit)}). Please wait a moment.`),
    });
  }
  const [username, sessionId, ...extra] = args.split(/\s+/).filter(Boolean);
  if (!username || extra.length > 0) {
    return NextResponse.json({ messages: errorMessage("Usage: `/register <username> [session-id]`") });
  }

  const outcome = await registerPlayer({
    username,
    sessionId,
    presentedToken: request.cookies.get(COOKIE_NAMES.playerToken)?.value,
  });
  if (!outcome.ok) {
    return NextResponse.json({ messages: errorMessage(`**${outcome.error}.** ${outcome.detail}`) });
  }

  const greeting = outcome.newToken ? "Registered as" : "Welcome back,";
  const response = NextResponse.json({
    messages: [
      {
        role: "assistant",
        text: `${greeting} **${outcome.username}** (session \`${outcome.sessionId}\`). Type \`/help\` for commands, or just start chatting.`,
      },
    ],
    // A different player's session, so the client drops the old conversation.
    newSession: true,
    username: outcome.username,
    sessionId: outcome.sessionId,
    progress: await progressOf(outcome.username),
  });
  setIdentityCookies(response.cookies, outcome);
  return response;
}
