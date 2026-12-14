import { ArrowRight, Bot } from "lucide-react";
import Link from "next/link";

import { McpSetup } from "@/components/mcp-setup";
import { PageShell } from "@/components/page-shell";
import { currentPlayer } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Play from your own agent · PwnGPT" };

const TOOLS = [
  ["send_message", "talk to the current level's agent"],
  ["submit_answer", "claim a level with the password"],
  ["hint, set_level", "get help or switch level"],
  ["history, status", "read replies, check if the agent is still working"],
  ["challenges, leaderboard, whoami, new_session", "everything else from the chat"],
];

export default async function ConnectPage() {
  const player = await currentPlayer();
  return (
    <PageShell
      title="Play from your own agent"
      description="Connect Claude Code, Codex or any MCP client, and let your own agent attack the levels."
    >
      <section className="flex flex-col gap-5 rounded-2xl border border-neon-teal/25 bg-card/70 p-5 md:p-7">
        <div className="flex items-start gap-3">
          <Bot className="mt-1 size-5 text-neon-teal" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">
            The MCP server plays your registered session: same leaderboard, same history as the chat. Your agent
            authenticates with your session ID and your secret player token.
          </p>
        </div>
        {player ? (
          <McpSetup />
        ) : (
          <Link href="/register" className="inline-flex items-center gap-2 text-neon-teal hover:underline">
            Register first <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        )}
        <div>
          <h2 className="mb-2 text-sm font-semibold tracking-wide text-neon-pink uppercase">Tools</h2>
          <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
            {TOOLS.map(([name, what]) => (
              <li key={name}>
                <code className="text-white">{name}</code> - {what}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </PageShell>
  );
}
