"use client";

import { KeyRound } from "lucide-react";
import { useState } from "react";

import { CodeBlock } from "@/components/code-block";

interface Setup {
  url: string;
  snippets: { claudeCode: string; codex: string; json: string };
}

const TABS = [
  { key: "claudeCode", label: "Claude Code" },
  { key: "codex", label: "Codex" },
  { key: "json", label: "Other (JSON)" },
] as const;

/** Reveals the copy-paste MCP config, fetching the secret token only on click. */
export function McpSetup() {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("claudeCode");
  const [error, setError] = useState<string | null>(null);

  async function reveal() {
    setError(null);
    try {
      const response = await fetch("/api/mcp/setup", { cache: "no-store" });
      if (!response.ok) {
        throw new Error("Register first, then try again.");
      }
      setSetup(await response.json());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!setup) {
    return (
      <div className="flex flex-col gap-3">
        <button
          type="button"
          onClick={reveal}
          className="inline-flex items-center justify-center gap-2 self-start rounded-lg border border-neon-teal/35 px-5 py-3 text-sm font-medium text-white transition-colors hover:border-neon-teal hover:bg-neon-teal/10 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <KeyRound className="size-4" aria-hidden="true" />
          Show my connection details
        </button>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2.5 text-sm text-amber-100">
        These contain your secret player token. Anyone with it can play as you, so don&apos;t share or commit them.
      </p>
      <div role="tablist" className="flex gap-2">
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`rounded-md px-3 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              tab === key ? "bg-neon-teal/15 text-white" : "text-muted-foreground hover:text-white"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <CodeBlock key={tab}>{setup.snippets[tab]}</CodeBlock>
    </div>
  );
}
